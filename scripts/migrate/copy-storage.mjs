#!/usr/bin/env node
// คัดลอกไฟล์ใน Supabase Storage จากโปรเจกต์เก่า (Lovable Cloud) ไปโปรเจกต์ใหม่
// - ไม่เขียนไฟล์ลงดิสก์ (ผ่านหน่วยความจำเท่านั้น เพราะมีข้อมูลส่วนบุคคล)
// - รันซ้ำได้ (upsert) และตรวจผลด้วยชื่อ+ขนาดไฟล์ท้ายงาน
//
// ตัวแปรสภาพแวดล้อม:
//   OLD_ACCESS_TOKEN  access token ของแอดมินที่ล็อกอินอยู่ในระบบเก่า (หมดอายุราว 1 ชั่วโมง)
//   NEW_SERVICE_KEY   service_role / secret key ของโปรเจกต์ใหม่
//   OLD_URL, OLD_ANON_KEY, NEW_URL  (ไม่ใส่ก็ได้: อ่านค่าเริ่มต้นจาก .env / ref ใหม่)
// ตัวเลือก: --list (แค่ดูรายการต้นทาง ไม่คัดลอก)  --verify (แค่เทียบต้นทางกับปลายทาง)

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const BUCKETS = ["employee-photos", "leave-attachments", "employee-documents", "contract-attachments", "signatures"];
const NEW_REF = process.env.EXPECTED_NEW_REF || "ykakcneaozadkzreypag"; // ใช้ EXPECTED_NEW_REF เฉพาะตอนทดสอบกับเซิร์ฟเวอร์จำลอง

const args = new Set(process.argv.slice(2));
const LIST_ONLY = args.has("--list");
const VERIFY_ONLY = args.has("--verify");

function readDotEnv() {
  try {
    const p = join(dirname(fileURLToPath(import.meta.url)), "..", "..", ".env");
    const out = {};
    for (const line of readFileSync(p, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"]*)"?\s*$/);
      if (m) out[m[1]] = m[2];
    }
    return out;
  } catch { return {}; }
}
const dot = readDotEnv();
const OLD_URL = (process.env.OLD_URL || dot.VITE_SUPABASE_URL || "").replace(/\/$/, "");
const OLD_ANON = process.env.OLD_ANON_KEY || dot.VITE_SUPABASE_PUBLISHABLE_KEY || "";
const OLD_TOKEN = (process.env.OLD_ACCESS_TOKEN || "").trim();
const NEW_URL = (process.env.NEW_URL || `https://${NEW_REF}.supabase.co`).replace(/\/$/, "");
const NEW_KEY = (process.env.NEW_SERVICE_KEY || "").trim();

function die(msg) { console.error("ผิดพลาด: " + msg); process.exit(1); }
if (!OLD_URL || !OLD_ANON) die("ไม่พบ OLD_URL / OLD_ANON_KEY (ควรอ่านจาก .env ของโปรเจกต์)");
if (!OLD_TOKEN) die("ต้องตั้ง OLD_ACCESS_TOKEN");
if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(OLD_TOKEN))
  die("OLD_ACCESS_TOKEN ไม่ใช่ token (ต้องเป็นข้อความยาวคั่นด้วยจุด 2 จุด ขึ้นต้น eyJ) — น่าจะคัดลอกผิดอย่าง: ให้รันคำสั่ง copy(...) ใน Console ของ ensepro.com แล้วรัน $env:OLD_ACCESS_TOKEN = (Get-Clipboard).Trim() ทันที");
if (NEW_KEY && !/^(sb_secret_[A-Za-z0-9_-]+|eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.test(NEW_KEY))
  die("NEW_SERVICE_KEY ไม่ใช่คีย์ (ต้องขึ้นต้น sb_secret_ หรือ eyJ และไม่มีช่องว่าง) — ตั้งค่าใหม่ด้วย $env:NEW_SERVICE_KEY = \"คีย์\"");
if (OLD_URL === NEW_URL) die("ต้นทางกับปลายทางเป็นโปรเจกต์เดียวกัน");
if (!NEW_URL.includes(NEW_REF)) die(`NEW_URL ไม่ใช่โปรเจกต์ใหม่ (${NEW_REF}) จึงไม่ดำเนินการ`);
if (!LIST_ONLY && !NEW_KEY) die("ต้องตั้ง NEW_SERVICE_KEY");

const enc = (p) => p.split("/").map(encodeURIComponent).join("/");
const oldHeaders = { apikey: OLD_ANON, Authorization: `Bearer ${OLD_TOKEN}` };
const newHeaders = { apikey: NEW_KEY, Authorization: `Bearer ${NEW_KEY}` };

async function http(url, init, what) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, init);
      if (res.status >= 500 && attempt < 3) { await new Promise((r) => setTimeout(r, 800 * attempt)); continue; }
      return res;
    } catch (e) {
      if (attempt === 3) throw new Error(`${what}: ${e.message}`);
      await new Promise((r) => setTimeout(r, 800 * attempt));
    }
  }
}

// รายการไฟล์ทั้งหมดใน bucket (เดินเข้าโฟลเดอร์ซ้อนด้วย)
async function listAll(base, headers, bucket, prefix = "") {
  const files = [];
  for (let offset = 0; ; offset += 100) {
    const res = await http(`${base}/storage/v1/object/list/${bucket}`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ prefix, limit: 100, offset, sortBy: { column: "name", order: "asc" } }),
    }, `list ${bucket}/${prefix}`);
    if (!res.ok) throw new Error(`list ${bucket}/${prefix} -> HTTP ${res.status} ${await res.text()}`);
    const items = await res.json();
    for (const it of items) {
      const path = prefix ? `${prefix}/${it.name}` : it.name;
      if (it.id === null || it.id === undefined) files.push(...(await listAll(base, headers, bucket, path)));
      else files.push({ path, size: Number(it.metadata?.size ?? 0), type: it.metadata?.mimetype || "application/octet-stream" });
    }
    if (items.length < 100) break;
  }
  return files;
}

const fmt = (n) => (n / 1024 / 1024).toFixed(2) + " MB";

async function main() {
  const plan = {};
  console.log("อ่านรายการไฟล์จากระบบเก่า...");
  for (const b of BUCKETS) {
    plan[b] = await listAll(OLD_URL, oldHeaders, b);
    const total = plan[b].reduce((s, f) => s + f.size, 0);
    console.log(`  ${b}: ${plan[b].length} ไฟล์ (${fmt(total)})`);
  }
  if (LIST_ONLY) return;

  let copied = 0, failed = 0;
  if (!VERIFY_ONLY) {
    for (const b of BUCKETS) {
      for (const f of plan[b]) {
        try {
          const dl = await http(`${OLD_URL}/storage/v1/object/authenticated/${b}/${enc(f.path)}`, { headers: oldHeaders }, `download ${b}/${f.path}`);
          if (!dl.ok) throw new Error(`ดาวน์โหลด HTTP ${dl.status}`);
          const buf = Buffer.from(await dl.arrayBuffer());
          const up = await http(`${NEW_URL}/storage/v1/object/${b}/${enc(f.path)}`, {
            method: "POST",
            headers: { ...newHeaders, "Content-Type": f.type, "x-upsert": "true", "cache-control": "max-age=3600" },
            body: buf,
          }, `upload ${b}/${f.path}`);
          if (!up.ok) throw new Error(`อัปโหลด HTTP ${up.status} ${await up.text()}`);
          copied++;
          if (copied % 10 === 0) console.log(`  คัดลอกแล้ว ${copied} ไฟล์...`);
        } catch (e) {
          failed++;
          console.error(`  ล้มเหลว ${b}/${f.path}: ${e.message}`);
        }
      }
    }
    console.log(`คัดลอกสำเร็จ ${copied} ไฟล์ ล้มเหลว ${failed} ไฟล์`);
  }

  console.log("ตรวจเทียบต้นทาง/ปลายทาง...");
  let ok = true;
  for (const b of BUCKETS) {
    const dst = await listAll(NEW_URL, newHeaders, b);
    const dstMap = new Map(dst.map((f) => [f.path, f.size]));
    const missing = plan[b].filter((f) => !dstMap.has(f.path));
    const wrong = plan[b].filter((f) => dstMap.has(f.path) && dstMap.get(f.path) !== f.size);
    const good = missing.length === 0 && wrong.length === 0;
    ok = ok && good;
    console.log(`  ${b}: ต้นทาง ${plan[b].length} / ปลายทาง ${dst.length} -> ${good ? "ตรงกัน" : `ไม่ตรง (ขาด ${missing.length}, ขนาดต่าง ${wrong.length})`}`);
    for (const f of missing.slice(0, 5)) console.log(`     ขาด: ${f.path}`);
  }
  console.log(ok && failed === 0 ? "ผลรวม: ผ่านทั้งหมด" : "ผลรวม: มีรายการไม่ตรง");
  process.exitCode = ok && failed === 0 ? 0 : 2;
}

main().catch((e) => die(e.message));
