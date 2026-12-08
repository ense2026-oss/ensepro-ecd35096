// Shared cache for company_settings reads.
//
// Many contexts/hooks (branding, module settings, field options, payroll config,
// locations, ...) each used to fire their own SELECT per key on every page load.
// With high per-request backend latency that stacked up to several seconds.
// This module dedupes concurrent fetches (single-flight), caches results for a
// short TTL, and BATCHES keys requested in the same ~15 ms window into a single
// `key IN (...)` request, so a page load costs one request however many keys the
// shell asks for.

import { supabase } from "@/integrations/supabase/client";

const TTL_MS = 60_000;
const BATCH_WINDOW_MS = 15;

const cache = new Map<string, { value: unknown; ts: number }>();
const inflight = new Map<string, Promise<unknown>>();

interface Waiter { resolve: (v: unknown) => void }
const queue = new Map<string, Waiter[]>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;

// ผู้ที่ยังไม่ล็อกอิน (role anon) อ่านได้แค่บาง key (branding, display_settings) —
// key อื่นจะได้ null ผลที่ได้ตอนนั้นต้องไม่ค้างข้ามการล็อกอิน/ล็อกเอาต์/สลับผู้ใช้
// ไม่เช่นนั้นหลังล็อกอินจะเห็น module_settings ฯลฯ เป็นค่า null จนกว่า cache หมดอายุ
// `epoch` กันกรณีคำขอที่ยิงตอนเป็น anon เสร็จหลังล็อกอินแล้ว (ห้ามเขียนลง cache)
let epoch = 0;
let lastUserId: string | null | undefined;
supabase.auth.onAuthStateChange((_event, session) => {
  const uid = session?.user?.id ?? null;
  if (lastUserId !== undefined && uid !== lastUserId) {
    epoch++;
    cache.clear();
    inflight.clear();
  }
  lastUserId = uid;
});

async function flush(): Promise<void> {
  flushTimer = null;
  const batch = new Map(queue);
  queue.clear();
  const keys = [...batch.keys()];
  if (keys.length === 0) return;
  const startEpoch = epoch;

  const settle = (key: string, value: unknown) => {
    for (const w of batch.get(key) ?? []) w.resolve(value);
  };

  try {
    const { data, error } = await supabase
      .from("company_settings")
      .select("key, value")
      .in("key", keys);
    if (error) {
      for (const k of keys) settle(k, cache.get(k)?.value ?? null);
      return;
    }
    const found = new Map<string, unknown>();
    for (const row of (data ?? []) as { key: string; value: unknown }[]) found.set(row.key, row.value ?? null);
    const now = Date.now();
    for (const k of keys) {
      const value = found.get(k) ?? null;
      if (startEpoch === epoch) cache.set(k, { value, ts: now });
      settle(k, value);
    }
  } catch {
    for (const k of keys) settle(k, cache.get(k)?.value ?? null);
  }
}

export async function getCompanySetting<T = unknown>(key: string): Promise<T | null> {
  const cached = cache.get(key);
  if (cached && Date.now() - cached.ts < TTL_MS) return cached.value as T | null;

  const pending = inflight.get(key);
  if (pending) return pending as Promise<T | null>;

  const promise = new Promise<unknown>((resolve) => {
    const waiters = queue.get(key) ?? [];
    waiters.push({ resolve });
    queue.set(key, waiters);
    if (!flushTimer) flushTimer = setTimeout(() => { void flush(); }, BATCH_WINDOW_MS);
  }).finally(() => {
    inflight.delete(key);
  });

  inflight.set(key, promise);
  return promise as Promise<T | null>;
}

/** Update the cache after a successful write so readers don't refetch. */
export function setCompanySettingCache(key: string, value: unknown): void {
  cache.set(key, { value, ts: Date.now() });
}

/** Force the next read to hit the database. */
export function invalidateCompanySetting(key: string): void {
  cache.delete(key);
}
