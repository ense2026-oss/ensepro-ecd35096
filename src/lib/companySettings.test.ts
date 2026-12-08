import { describe, it, expect, vi, beforeEach } from "vitest";

type Row = { key: string; value: unknown };
type AuthCb = (event: string, session: { user: { id: string } } | null) => void;

// ผู้ที่ยังไม่ล็อกอิน (anon) อ่านได้แค่ branding; ผู้ล็อกอินแล้วอ่านได้ทุก key
const h = vi.hoisted(() => {
  const state = {
    role: "anon" as "anon" | "authenticated",
    gate: null as Promise<void> | null,
    authCb: undefined as undefined | ((event: string, session: { user: { id: string } } | null) => void),
  };
  const ROWS = [
    { key: "branding", value: { programName: "ENSEPro" } },
    { key: "module_settings", value: { contracts: false } },
  ];
  const inMock = vi.fn(async (_col: string, keys: string[]) => {
    const role = state.role; // อ่านสิทธิ์ ณ ตอนยิงคำขอ
    if (state.gate) await state.gate;
    const visible = role === "anon" ? ROWS.filter((r) => r.key === "branding") : ROWS;
    return { data: visible.filter((r) => keys.includes(r.key)), error: null };
  });
  return { state, inMock };
});

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      onAuthStateChange: (cb: AuthCb) => {
        h.state.authCb = cb;
        return { data: { subscription: { unsubscribe() {} } } };
      },
    },
    from: () => ({ select: () => ({ in: h.inMock }) }),
  },
}));

const tick = (ms = 40) => new Promise((r) => setTimeout(r, ms));

describe("companySettings cache vs. auth changes", () => {
  let getCompanySetting: <T = unknown>(key: string) => Promise<T | null>;

  beforeEach(async () => {
    vi.resetModules();
    h.inMock.mockClear();
    h.state.role = "anon";
    h.state.gate = null;
    ({ getCompanySetting } = await import("./companySettings"));
    h.state.authCb?.("INITIAL_SESSION", null);
  });

  it("anon gets null for a restricted key, and the null is not kept after login", async () => {
    expect(await getCompanySetting("module_settings")).toBeNull();

    h.state.role = "authenticated";
    h.state.authCb?.("SIGNED_IN", { user: { id: "u1" } });

    expect(await getCompanySetting("module_settings")).toEqual({ contracts: false });
    expect(h.inMock).toHaveBeenCalledTimes(2);
  });

  it("an anon request that finishes after login does not poison the cache", async () => {
    let release!: () => void;
    h.state.gate = new Promise<void>((r) => { release = r; });

    const pending = getCompanySetting("module_settings");
    await tick(); // ให้คำขอ anon ถูกยิงและค้างรอ gate

    h.state.gate = null;
    h.state.role = "authenticated";
    h.state.authCb?.("SIGNED_IN", { user: { id: "u1" } });
    release();

    expect(await pending).toBeNull(); // ผู้เรียกเดิมได้ผลตอนยังเป็น anon
    expect(await getCompanySetting("module_settings")).toEqual({ contracts: false });
  });

  it("a token refresh for the same user keeps the cache", async () => {
    h.state.role = "authenticated";
    h.state.authCb?.("SIGNED_IN", { user: { id: "u1" } });

    await getCompanySetting("module_settings");
    h.state.authCb?.("TOKEN_REFRESHED", { user: { id: "u1" } });
    await getCompanySetting("module_settings");

    expect(h.inMock).toHaveBeenCalledTimes(1);
  });

  it("logging out clears what the signed-in user could see", async () => {
    h.state.role = "authenticated";
    h.state.authCb?.("SIGNED_IN", { user: { id: "u1" } });
    expect(await getCompanySetting("module_settings")).toEqual({ contracts: false });

    h.state.role = "anon";
    h.state.authCb?.("SIGNED_OUT", null);
    expect(await getCompanySetting("module_settings")).toBeNull();
  });
});
