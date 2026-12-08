#!/usr/bin/env node
// สำรองไฟล์ใน Supabase Storage (รูปพนักงาน, ใบลา ฯลฯ) ลงดิสก์ในเครื่อง (นอก repo)
// รันซ้ำได้: ข้ามไฟล์ที่มีอยู่แล้วและขนาดเท่ากัน ไม่ลบไฟล์ที่เคยสำรองไว้
//
//   $env:NEW_SERVICE_KEY = "sb_secret_..."     (พิมพ์ในบรรทัดเดียว)
//   node backup-storage.mjs [โฟลเดอร์ปลายทาง]   ค่าเริ่มต้น D:\Project\000-ENSEPro\Backup\auto-storage
//
// ไฟล์ที่ได้มีข้อมูลส่วนบุคคล ห้ามอัปโหลด/commit
import { mkdirSync, existsSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const REF = process.env.EXPECTED_REF || "ykakcneaozadkzreypag"; // EXPECTED_REF ใช้เฉพาะตอนทดสอบกับเซิร์ฟเวอร์จำลอง
const BASE = (process.env.SUPABASE_URL || `https://${REF}.supabase.co`).replace(/\/$/, "");
const KEY = (process.env.NEW_SERVICE_KEY || "").trim();
const OUT = process.argv[2] || "D:\\Project\\000-ENSEPro\\Backup\\auto-storage";
const BUCKETS = ["employee-photos", "leave-attachments", "employee-documents", "contract-attachments", "signatures"];

function die(m) { console.error("ผิดพลาด: " + m); process.exit(1); }
if (!BASE.includes(REF)) die(`SUPABASE_URL ไม่ใช่โปรเจกต์ ${REF}`);
if (!/^(sb_secret_[A-Za-z0-9_-]+|eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.test(KEY))
  die("ต้องตั้ง NEW_SERVICE_KEY เป็นคีย์ sb_secret_… (ในบรรทัดเดียว ในเครื่องหมายคำพูด)");

const headers = { apikey: KEY, Authorization: `Bearer ${KEY}` };
const enc = (p) => p.split("/").map(encodeURIComponent).join("/");

async function http(url, init, what) {
  for (let a = 1; a <= 3; a++) {
    try {
      const r = await fetch(url, init);
      if (r.status >= 500 && a < 3) { await new Promise((s) => setTimeout(s, 800 * a)); continue; }
      return r;
    } catch (e) {
      if (a === 3) throw new Error(`${what}: ${e.message}`);
      await new Promise((s) => setTimeout(s, 800 * a));
    }
  }
}

async function listAll(bucket, prefix = "") {
  const files = [];
  for (let offset = 0; ; offset += 100) {
    const r = await http(`${BASE}/storage/v1/object/list/${bucket}`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ prefix, limit: 100, offset, sortBy: { column: "name", order: "asc" } }),
    }, `list ${bucket}/${prefix}`);
    if (!r.ok) throw new Error(`list ${bucket}/${prefix} -> HTTP ${r.status} ${await r.text()}`);
    const items = await r.json();
    for (const it of items) {
      const path = prefix ? `${prefix}/${it.name}` : it.name;
      if (it.id === null || it.id === undefined) files.push(...(await listAll(bucket, path)));
      else files.push({ path, size: Number(it.metadata?.size ?? 0) });
    }
    if (items.length < 100) break;
  }
  return files;
}

async function main() {
  let copied = 0, skipped = 0, failed = 0, total = 0;
  for (const b of BUCKETS) {
    const files = await listAll(b);
    total += files.length;
    for (const f of files) {
      const dest = join(OUT, b, ...f.path.split("/"));
      try {
        if (existsSync(dest) && statSync(dest).size === f.size) { skipped++; continue; }
        const r = await http(`${BASE}/storage/v1/object/${b}/${enc(f.path)}`, { headers }, `download ${b}/${f.path}`);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const buf = Buffer.from(await r.arrayBuffer());
        if (buf.length !== f.size) throw new Error(`ขนาดไม่ตรง (${buf.length} ≠ ${f.size})`);
        mkdirSync(dirname(dest), { recursive: true });
        writeFileSync(dest, buf);
        copied++;
      } catch (e) { failed++; console.error(`  ล้มเหลว ${b}/${f.path}: ${e.message}`); }
    }
    console.log(`  ${b}: ${files.length} ไฟล์`);
  }
  console.log(`สำรองไฟล์ใหม่ ${copied}, ข้าม (มีแล้ว) ${skipped}, ล้มเหลว ${failed}, รวมในระบบ ${total} -> ${OUT}`);
  console.log(failed === 0 ? "ผลรวม: สำเร็จ" : "ผลรวม: มีไฟล์ล้มเหลว");
  process.exitCode = failed === 0 ? 0 : 2;
}
main().catch((e) => die(e.message));
