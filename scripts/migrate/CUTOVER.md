# แผน Cutover: ย้ายระบบ ENSEPro จาก Lovable Cloud ไป Supabase ของเราเอง

โปรเจกต์ใหม่: ref `ykakcneaozadkzreypag` (Singapore, แผนฟรี) · โปรเจกต์เก่า (Lovable Cloud): ref `typckluzuzpxznrlrprq`

ซ้อมไปแล้ว (2026-12-08): ฐานข้อมูล (ตรวจตรงกับต้นทางทุกบรรทัด), ไฟล์ใน Storage (83 ไฟล์), edge functions 15 ตัว, ล็อกอิน/รูป/อ่านข้อมูลผ่านแอปในเครื่อง
ข้อมูลที่ซ้อมเป็นชุดเก่า ตอนย้ายจริงต้อง export ใหม่ แล้ว **ล้างปลายทางก่อนนำเข้า**

ค่าลับทุกตัวที่เคยพิมพ์ในแชตช่วงซ้อม (รหัสผ่านฐานข้อมูลใหม่, service_role key, access token) ให้ถือว่าเปิดเผยแล้ว → เปลี่ยนก่อนใช้งานจริง (ข้อ A2)

---

## A. เตรียมการ (ทำล่วงหน้า ไม่กระทบผู้ใช้)

- [ ] **A1. เก็บกวาดฝั่ง Lovable** (ผ่านแอป/SQL editor ของ Lovable)
  - ลบพนักงานทดสอบ `test.t`, `test.m` ผ่านหน้าพนักงาน
  - ตัดสินใจบัญชีเก่ากลุ่มตรวจสอบ (`.claude/delete-old-accounts-review-group.sql`, และ `natthaphoncmu@gmail.com`)
  - ยืนยันว่าปิด Sign-up และ Anonymous sign-in แล้ว
- [ ] **A2. เปลี่ยนค่าลับของ Supabase ใหม่** (Dashboard ของโปรเจกต์ `ensepro`)
  - Project Settings → Database → Reset database password → เก็บใน password manager
  - Project Settings → API Keys → ลบ secret key `sb_secret_…` ตัวที่ใช้ซ้อม (วันจริงสร้างตัวใหม่ ใช้ แล้วลบอีกครั้ง)
  - Account → Access Tokens → ลบ token `deploy-functions`
- [ ] **A3. ตั้งค่า Auth ของโปรเจกต์ใหม่**: Authentication → URL Configuration → Site URL = `https://ensepro.com` และเพิ่มใน Redirect URLs (ตรวจว่า Sign-up ปิด, Anonymous ปิด, Confirm email เปิด)
- [x] **A4. ตรวจที่ Vercel (ทำแล้ว 2026-12-08)**: โปรเจกต์ `ensepro-ecd35096` ไม่มี Environment Variables ใดๆ ตั้งไว้ (ทั้ง Project และ Shared) → build ใช้ค่าจากไฟล์ `.env` ใน repo ล้วนๆ ดังนั้นการสวิตช์คือ commit แก้ `.env` อย่างเดียว (ไม่ต้องตั้งค่าใน Vercel)
- [ ] **A5. อุปกรณ์สแกนหน้า (ADMS)**: ตอนนี้ชี้ไปที่ `…typckluzuzpxznrlrprq.supabase.co/functions/v1/facescan-adms` ต้องเปลี่ยนเป็น `https://ykakcneaozadkzreypag.supabase.co/functions/v1/facescan-adms` ตอนสวิตช์ (ข้อ C7) → เตรียมวิธีเข้าหน้าตั้งค่าเครื่อง และยืนยันว่าเครื่องเก็บบันทึกไว้ในเครื่องแล้วส่งย้อนหลังได้ ถ้าไม่ได้ ให้ใช้ปุ่มนำเข้าไฟล์สแกนในหน้าเวลาทำงาน (FaceScanFileImportDialog) ย้อนหลัง
- [ ] **A6. นัดช่วงปิดปรับปรุง** (แนะนำช่วงเย็น/วันหยุด ใช้เวลารวมประมาณ 60–90 นาที, ช่วงที่ผู้ใช้ใช้ไม่ได้ประมาณ 45 นาที) แจ้งพนักงานว่า **ทุกคนต้องล็อกอินใหม่ 1 ครั้ง** (รหัสผ่านเดิมใช้ได้ เซสชันเดิมไม่ย้ายตาม)
- [ ] **A7. ตรวจเครื่องมือ**: Docker Desktop เปิดอยู่, `git pull` ล่าสุด, ลบ container ซ้อมเก่า `docker rm -f ensepro-src ensepro-tgt2` และ `docker network rm ensepro-net`

## B. วัน Cutover — เตรียมข้อมูลบนโปรเจกต์ใหม่ (ยังไม่กระทบผู้ใช้จริงจนถึง C3)

> เริ่มนับ "ช่วงห้ามแก้ข้อมูล" ตั้งแต่ B1: ข้อมูลที่พนักงานบันทึกบน Lovable หลัง export จะไม่ตามมา → ประกาศให้หยุดบันทึกก่อน

- [ ] **B1. ประกาศหยุดใช้ระบบ** แล้ว export: ใน Lovable ใช้ "Export project data" แบบที่ทำไว้ตอนซ้อม → ได้ไฟล์ `.zip` เก็บที่ `D:\Project\000-ENSEPro\Backup\ensepro_YYMMDD.backup.zip` แล้วแตก zip (ไฟล์มีข้อมูลส่วนบุคคล ห้ามอัปโหลด/commit)
- [ ] **B2. กู้เป็นต้นทางชั่วคราวใน Docker** (Git Bash)
  ```bash
  cd /c/Users/TORYMEDIA/Desktop/Projects/ENSEPro/scripts/migrate
  ./restore-export.sh /d/Project/000-ENSEPro/Backup/ensepro_YYMMDD.backup ensepro-src src
  ```
  ต้องเห็น `auth.users=…` และจำนวนตารางใน public = 42 (มี `employees_ping`) error ทั้งหมดต้องเป็นเรื่อง `supabase_vault` เท่านั้น
- [ ] **B3. สร้างไฟล์ย้ายข้อมูล**
  ```bash
  ./build-migration-files.sh ensepro-src src /d/Project/000-ENSEPro/Backup/migration-YYMMDD
  ```
- [ ] **B4. นำเข้าโปรเจกต์ใหม่แบบล้างก่อน** (PowerShell; ใช้ Session pooler string จากปุ่ม Connect, `@` ในรหัสผ่านเขียนเป็น `%40`; ตอบคำยืนยันด้วย `RESET` ตรงๆ)
  ```powershell
  cd C:\Users\TORYMEDIA\Desktop\Projects\ENSEPro\scripts\migrate
  .\apply-to-supabase.ps1 -Dir "D:\Project\000-ENSEPro\Backup\migration-YYMMDD" -Reset
  ```
  ต้องได้ `จำนวนแถวตรงกับต้นทาง: True` และ `โครงสร้างตรงกับต้นทาง: True`
- [ ] **B5. คัดลอกไฟล์ Storage** — สร้าง service_role secret key ใหม่ + ดึง token แอดมินจากแอปเก่า (ล็อกอิน ensepro.com แล้วรันใน Console `a=document.createElement('a');a.href='data:text/plain,'+JSON.parse(localStorage['sb-typckluzuzpxznrlrprq-auth-token']).access_token;a.download='tok.txt';a.click()` ลบ tok.txt ทันทีหลังใช้) แล้ว
  ```powershell
  $env:OLD_ACCESS_TOKEN = (Get-Content "<path>\tok.txt" -Raw).Trim()
  $env:NEW_SERVICE_KEY = "<คีย์>"     # พิมพ์ในบรรทัดเดียว ในเครื่องหมายคำพูด
  node copy-storage.mjs                 # ต้องจบด้วย "ผลรวม: ผ่านทั้งหมด"
  ```
  token แอดมินหมดอายุ ~1 ชั่วโมง ทำข้อนี้ทันทีหลัง B1
- [ ] **B6. Edge functions**: ถ้าโค้ดใน `supabase/functions` ไม่เปลี่ยนตั้งแต่ซ้อม ไม่ต้องทำซ้ำ (ตรวจ `.\deploy-functions.ps1` ได้ถ้าสงสัย ต้องใช้ access token ใหม่)
- [ ] **B7. ทดสอบในเครื่องก่อนสวิตช์** — สร้าง `.env.local` ชี้โปรเจกต์ใหม่ (URL + publishable key จาก Settings → API Keys) รัน `npm run dev` ล็อกอินแอดมิน ตรวจ: รายชื่อ/รูป/ใบลา/ลงเวลา/เรียกฟังก์ชันรีเซ็ตรหัสผ่านกับบัญชีทดสอบ แล้วลบ `.env.local`

## C. สวิตช์ (ช่วงที่ผู้ใช้ใช้ไม่ได้)

- [ ] **C1. สร้าง branch/commit เตรียมไว้** แก้ 2 ไฟล์ให้ชี้โปรเจกต์ใหม่ (publishable key เป็นค่าสาธารณะ commit ได้):
  - `.env`: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PROJECT_ID`, `VITE_SUPABASE_PUBLISHABLE_KEY` (และ `SUPABASE_*` ที่มีในไฟล์)
  - `supabase/config.toml`: `project_id = "ykakcneaozadkzreypag"`
- [x] **C2. Vercel Environment Variables**: ไม่ต้องทำ (ตรวจแล้วว่าไม่มีตัวแปรใน Vercel ใช้ `.env` ใน repo)
- [ ] **C3. Push ขึ้น main** (Vercel build ใหม่อัตโนมัติ ประมาณ 1–3 นาที) → เปิด https://ensepro.com แบบหน้าต่างไม่ระบุตัวตน
- [ ] **C4. ทดสอบบนเว็บจริง**: ล็อกอินแอดมิน / พนักงานทั่วไป, รูปพนักงาน, ลงเวลา (Check-in), ยื่นใบลา + แนบไฟล์, อนุมัติ, ดูสลิป, รีเซ็ตรหัสผ่านบัญชีทดสอบ (edge function), Realtime (เปิด 2 หน้าต่าง แก้ข้อมูลแล้วดูอีกหน้าอัปเดต)
- [ ] **C5. GitHub Secrets** (Settings → Secrets and variables → Actions) อัปเดต `SUPABASE_URL` = `https://ykakcneaozadkzreypag.supabase.co` และ `SUPABASE_ANON_KEY` = publishable key ใหม่ แล้วรัน workflow "Supabase keepalive" ด้วยมือ (Run workflow) ต้องได้ HTTP 200
- [ ] **C6. ประกาศเปิดระบบ** บอกพนักงานให้ล็อกอินใหม่ (รหัสเดิม) และกำชับให้เปลี่ยนรหัสผ่านทันทีที่เข้าได้
- [ ] **C7. อุปกรณ์สแกนหน้า**: เปลี่ยน URL ปลายทางตามข้อ A5 แล้วทดสอบสแกน 1 ครั้ง ดูว่าขึ้นในระบบ

### จุดตัดสินใจย้อนกลับ
- **ก่อน C3**: ยังไม่มีอะไรเปลี่ยนที่ผู้ใช้ → หยุดได้เลย ไม่เสียหาย
- **หลัง C3 ภายใน ~1 ชั่วโมง** พบปัญหาร้ายแรง → revert commit ของ C1 + คืนค่า Vercel env (ระบบกลับไปใช้ Lovable เดิมซึ่งยังไม่ถูกแตะ) ข้อมูลที่ถูกบันทึกบนระบบใหม่ช่วงนั้นต้องกรอกกลับเอง
- **หลังจากนั้น**: แก้ไปข้างหน้า (fix forward) ไม่ย้อนกลับ เพราะข้อมูลสองฝั่งจะไม่ตรงกัน

## D. หลังสวิตช์

- [ ] **D1. สำรองข้อมูลทันที** (แผนฟรีไม่มี backup อัตโนมัติ): `pg_dump` จาก Supabase ใหม่เก็บไว้นอกเครื่อง/ไดรฟ์สำรอง แล้วตั้งสำรองอัตโนมัติ (เช่น GitHub Actions รายสัปดาห์) ภายใน 1 สัปดาห์
- [ ] **D2. ลบค่าลับ**: ลบ service_role secret key ที่สร้างตอนวัน cutover, ลบ `tok.txt`, ปิดหน้าต่าง PowerShell ที่วางคีย์ไว้, ล้าง `OLD_ACCESS_TOKEN`/`NEW_SERVICE_KEY`
- [ ] **D3. ลบ container ชั่วคราว** `docker rm -f ensepro-src` และไฟล์ migration/export ในโฟลเดอร์สำรอง ถ้าไม่ใช้แล้ว (มีข้อมูลส่วนบุคคล)
- [ ] **D4. เฝ้าดู 14 วัน** (Supabase Dashboard → Logs / Advisors; ตรวจว่า keepalive ทำงาน): **ห้ามลบ Lovable Cloud และห้ามตัดการเชื่อม GitHub กับ Lovable ในช่วงนี้**
- [ ] **D5. เก็บกวาดข้อมูล** (ทำที่ระบบใหม่เมื่อเสถียร): ล้าง `system_logs` ที่เป็น log นำทาง/console เก่า (~90% ของตาราง) และหยุดบันทึกส่วนที่ไม่จำเป็น
- [ ] **D6. ลบ Lovable Cloud เป็นขั้นสุดท้าย** หลัง export สุดท้ายเก็บไว้และผ่านช่วงเฝ้าดู 14 วัน
- [ ] **D7. งานต่อยอด** (หลังย้ายเสร็จ): เปิด `pg_cron`/`pg_net` ถ้าจะดึงข้อมูลสแกนหน้าจากเวนเดอร์ใหม่ตามตาราง 06–10 น. / 16–19 น. ทุก 15 นาที + 00:00, ย้ายเอกสาร/ไฟล์แนบไป Google Drive, พิจารณา edge function เครื่องมือครั้งเดียวที่ยังไม่ได้ติดตั้ง (`reset-all-passwords`, `admin-fix-login-emails`, `admin-import-employees`, `admin-audit-logins`, `migrate-employee-photos`) เฉพาะเมื่อจำเป็น

## ข้อควรระวังที่พบระหว่างซ้อม
- Windows PowerShell 5.1: ไฟล์ `.ps1` ต้องบันทึกเป็น UTF-8 มี BOM ไม่เช่นนั้นภาษาไทยเพี้ยน
- รหัสผ่านที่มี `@` ใน connection string ให้เขียนเป็น `%40`
- ตอนวางคำสั่งใน PowerShell ให้วางทีละบรรทัดและรอให้กลับมาที่ `PS>` (วางหลายบรรทัดรวดเดียวทำให้บรรทัดถัดไปถูกอ่านเป็นค่าที่ถามจาก `Read-Host`)
- DevTools `copy()` อาจไม่เขียนคลิปบอร์ดจริง ใช้วิธีดาวน์โหลดเป็นไฟล์แทน
- Supabase ใหม่ให้สิทธิ์เริ่มต้นกับตารางใหม่เกินที่ต้นทางให้ ไฟล์ `10_schema_public.sql` จึงถอนสิทธิ์ก่อนสร้างตาราง และตัวตรวจโครงสร้างเทียบสิทธิ์ของตาราง คอลัมน์ และฟังก์ชันด้วย
- Session ไม่ถูกย้าย ผู้ใช้ทุกคนต้องล็อกอินใหม่
