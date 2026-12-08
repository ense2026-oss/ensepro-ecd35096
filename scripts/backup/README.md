# สำรองข้อมูล ENSEPro (Supabase แผนฟรี ไม่มี backup อัตโนมัติ)

ไฟล์สำรองมีข้อมูลส่วนบุคคลของพนักงาน (เลขบัตร ฯลฯ) และรหัสผ่านที่ถูกแฮช
**เก็บนอก repo เท่านั้น** (ค่าเริ่มต้น `D:\Project\000-ENSEPro\Backup\auto`) ห้าม commit / อัปโหลดที่สาธารณะ
repo นี้เป็น Public จึงห้ามใช้ GitHub Actions artifact เก็บไฟล์สำรอง

## สิ่งที่สำรอง
| ส่วน | สคริปต์ | ผลลัพธ์ |
|---|---|---|
| ฐานข้อมูล (schema public, auth, storage) | `backup-db.ps1` | `ensepro-YYYYMMDD-HHmm.backup` (เก็บ 8 ไฟล์ล่าสุด) |
| ไฟล์รูป/ใบลา/เอกสาร | `backup-storage.mjs` | โฟลเดอร์ `auto-storage\<bucket>\...` (เพิ่มเฉพาะไฟล์ใหม่) |

## ทำครั้งแรกด้วยมือ (PowerShell, วางทีละบรรทัด)
```powershell
cd C:\Users\TORYMEDIA\Desktop\Projects\ENSEPro\scripts\backup
.\backup-db.ps1
```
สคริปต์จะถาม connection string (Supabase → Connect → **Session pooler**, `@` ในรหัสผ่านเขียนเป็น `%40`)
ต้องจบด้วย "สำรองสำเร็จ ... ตรวจสารบัญไฟล์ผ่าน"

ไฟล์ Storage (ต้องใช้ secret key: Supabase → Project Settings → API Keys → New secret key; ใช้เสร็จให้ลบ):
```powershell
$env:NEW_SERVICE_KEY = "sb_secret_..."
node backup-storage.mjs
Remove-Item Env:NEW_SERVICE_KEY
```

## ตั้งให้รันเองทุกสัปดาห์ (เฉพาะฐานข้อมูล)
เก็บ connection string แบบเข้ารหัส (Windows DPAPI ถอดได้เฉพาะ user นี้บนเครื่องนี้) หนึ่งครั้ง:
```powershell
.\backup-db.ps1 -SaveCredential
```
แล้วลงทะเบียน Task (ทุกวันอาทิตย์ 02:00 — เครื่องและ Docker Desktop ต้องเปิดอยู่):
```powershell
schtasks /Create /TN "ENSEPro DB backup" /SC WEEKLY /D SUN /ST 02:00 /TR "powershell -NoProfile -ExecutionPolicy Bypass -File C:\Users\TORYMEDIA\Desktop\Projects\ENSEPro\scripts\backup\backup-db.ps1 -Unattended"
```
ถ้ารีเซ็ตรหัสผ่านฐานข้อมูล ให้รัน `-SaveCredential` ใหม่ ตรวจผลล่าสุดเป็นระยะว่ามีไฟล์ใหม่ในโฟลเดอร์สำรอง

## วิธีกู้คืน (ทดสอบแล้วว่าข้อมูลครบ: พนักงาน/ลงเวลา/ใบลา/สลิป/auth/storage objects ตรงกันทุกตาราง)
1. กู้ลงฐานข้อมูลชั่วคราวใน Docker เพื่อตรวจ/ดึงข้อมูล (Git Bash):
   ```bash
   cd scripts/migrate
   ./restore-export.sh /d/Project/000-ENSEPro/Backup/auto/ensepro-YYYYMMDD-HHmm.backup ensepro-restore src
   ```
   error `schema "public" already exists` และเรื่อง `supabase_vault` เป็นเรื่องปกติ
2. กู้กลับเข้า Supabase จริง: ใช้ขั้นตอนเดียวกับ `scripts/migrate/CUTOVER.md` ข้อ B3–B5
   (`build-migration-files.sh ensepro-restore src <โฟลเดอร์>` → `apply-to-supabase.ps1 -Reset` → ไฟล์ Storage คัดลอกกลับจาก `auto-storage`)
3. หลังกู้ ทุกคนต้องล็อกอินใหม่ (session ไม่ถูกเก็บในไฟล์สำรอง)
