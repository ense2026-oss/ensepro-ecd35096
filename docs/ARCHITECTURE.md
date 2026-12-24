# สถาปัตยกรรมระบบ ENSEPro (และต้นแบบสำหรับเว็บแอปตัวต่อไป)

เอกสารนี้อธิบายว่าส่วนต่าง ๆ ของระบบเชื่อมกันอย่างไร และมีเช็กลิสต์สำหรับเริ่มโปรเจกต์ใหม่ด้วยสถาปัตยกรรมเดียวกัน

> repo นี้เป็น **สาธารณะ** ห้ามเขียนรหัสผ่าน, service role key, secret key (`sb_secret_...`), access token (`sbp_...`)
> หรือ connection string ลงในไฟล์ใด ๆ ใน repo (รวมถึงเอกสารนี้) ค่าที่ใส่ได้มีแค่ URL กับ publishable key ของ Supabase

## 1. ภาพรวม

```mermaid
flowchart TB
    U["Users<br/>พนักงาน / แอดมิน"] --> V
    GH["GitHub<br/>branch main"] -->|build อัตโนมัติ| V
    CF["Cloudflare<br/>DNS เท่านั้น"] -->|ชี้โดเมน| V

    subgraph V["Vercel — React + Vite + TS (SPA)"]
        FE["src/ ... supabase-js"]
    end

    FE -->|HTTPS| SB

    subgraph SB["Supabase (free plan)"]
        AU["Auth"]
        PG["Postgres + RLS"]
        ST["Storage (private buckets)"]
        RT["Realtime"]
        EF["Edge Functions (Deno)"]
    end

    BK["scripts/backup<br/>(รันบนเครื่องเรา)"] -.->|pg_dump / ดาวน์โหลดไฟล์| SB
    GA["GitHub Actions<br/>keepalive ทุก 2 วัน"] -.->|อ่าน 1 แถว| SB
    DEV["เครื่องสแกนหน้า"] --> RL["Relay สาธารณะ<br/>(Deno Deploy / Cloudflare)"] --> EF
```

หลักคิดคือ **ไม่มีเซิร์ฟเวอร์ของเราเอง** หน้าเว็บเป็นไฟล์สถิติ ส่วนข้อมูล, ล็อกอิน, ไฟล์ และงานที่ต้องใช้สิทธิ์สูงอยู่บน Supabase ทั้งหมด

## 2. ส่วนประกอบ

| ส่วน | ใช้ทำอะไร | หมายเหตุ |
|---|---|---|
| **Vercel** | โฮสต์หน้าเว็บ (SPA) build อัตโนมัติจาก GitHub `main` | ไม่ได้ตั้ง env vars บน Vercel ใช้ `.env` ใน repo (มีแต่ค่าสาธารณะ) |
| **GitHub** | เก็บโค้ด, migrations, edge functions, workflow | repo สาธารณะ |
| **Cloudflare** | DNS ของโดเมนหลัก | ตั้งเป็น DNS only (เมฆเทา) อย่าแตะเรคคอร์ดอีเมล |
| **Supabase Auth** | ล็อกอิน | ผู้ใช้ล็อกอินด้วย username ระบบแปลงเป็นอีเมลภายใน `username@<โดเมนบริษัท>` |
| **Supabase Postgres** | ข้อมูลทั้งหมด | สิทธิ์คุมด้วย RLS + ตาราง `user_roles` + ฟังก์ชัน `has_role()` |
| **Supabase Storage** | ไฟล์ | bucket ทั้งหมดเป็น private: `employee-photos`, `employee-documents`, `leave-attachments`, `contract-attachments`, `signatures` |
| **Supabase Realtime** | อัปเดตหน้าจอสด | รวมทุก subscription ไว้ channel เดียวใน `src/lib/realtimeBus.ts` |
| **Edge Functions** | งานที่ต้องใช้ service role (สร้าง/รีเซ็ตบัญชี, เปลี่ยนอีเมล, รับข้อมูลเครื่องสแกน) | อยู่ใน `supabase/functions/` |
| **GitHub Actions** | `supabase-keepalive.yml` อ่านฐานข้อมูล 1 แถวทุก 2 วัน | กัน Supabase แพลนฟรี pause เมื่อไม่มีคนใช้ 7 วัน |
| **scripts/backup** | สำรอง DB (`pg_dump`) และไฟล์ Storage ลงเครื่อง | แพลนฟรีไม่มี backup อัตโนมัติ ดูวิธีใช้ใน `scripts/backup/README.md` |
| **scripts/migrate** | ย้ายข้อมูลระหว่างโปรเจกต์ Supabase | ใช้ตอน cutover จาก Lovable Cloud ดู `CUTOVER.md` |

## 3. โครงสร้างโฟลเดอร์

```
.
├─ src/
│  ├─ main.tsx, App.tsx          จุดเริ่มต้น + router (react-router-dom)
│  ├─ pages/                     หน้าแต่ละหน้า (Dashboard, Leave, Payroll, ...)
│  ├─ components/                คอมโพเนนต์ (shadcn/ui + ของเราเอง)
│  ├─ contexts/                  state กลาง: Auth, Permissions, Employee, Org, ...
│  ├─ hooks/                     usePageQuery, useModuleSettings, ...
│  ├─ lib/                       ตัวช่วย: realtimeBus, retry, employeePhoto, fetchAll, ...
│  └─ integrations/supabase/     client.ts + types.ts (สร้างจาก schema)
├─ supabase/
│  ├─ config.toml                project_id + verify_jwt รายฟังก์ชัน
│  ├─ migrations/                schema ทั้งหมดเป็นไฟล์ SQL เรียงตามเวลา (หลักการ: schema อยู่ใน repo)
│  └─ functions/<ชื่อ>/index.ts  Edge Functions
├─ .github/workflows/            keepalive
├─ scripts/backup, scripts/migrate
├─ facescan-relay/, facescan-bridge/   ส่วนเครื่องสแกนหน้า (เฉพาะ ENSEPro)
├─ vercel.json                   rewrite ทุก path ไป index.html + cache header
└─ .env                          VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY (ค่าสาธารณะ)
```

## 4. การไหลของข้อมูลสำคัญ

**4.1 ล็อกอิน**
ผู้ใช้กรอก username + รหัสผ่าน → หน้าเว็บแปลง username เป็นอีเมลภายใน → `supabase.auth.signInWithPassword` →
ได้ session เก็บใน browser (auto refresh) → `AuthContext` / `PermissionsContext` อ่านบทบาทจาก `user_roles`

**4.2 อ่าน/เขียนข้อมูลปกติ**
หน้าเว็บเรียก `supabase.from('ตาราง')...` ด้วย publishable key + JWT ของผู้ใช้ → Postgres ตรวจ **RLS** →
ส่งกลับเฉพาะแถวที่ผู้ใช้มีสิทธิ์ ไม่มีเซิร์ฟเวอร์กลางคอยกรอง สิทธิ์จึงต้องถูกต้องที่ RLS เสมอ ห้ามพึ่งการซ่อนปุ่มในหน้าเว็บ

**4.3 งานที่ต้องใช้สิทธิ์สูง (admin)**
หน้าเว็บเรียก Edge Function พร้อม JWT ของผู้เรียก → ฟังก์ชันตรวจ session (`auth.getUser`) และบทบาท (`user_roles`) →
ถ้าผ่านค่อยสร้าง client ด้วย `SUPABASE_SERVICE_ROLE_KEY` (ค่านี้ Supabase ใส่ให้ฟังก์ชันเอง ไม่อยู่ใน repo) แล้วทำงาน
ตัวอย่าง: `admin-reset-password`, `admin-update-email`, `create-employee-auth`, `sync-employee-role`

**4.4 ไฟล์/รูป**
อัปโหลดเข้า bucket private → เก็บ **path** ลงตาราง → ตอนแสดงผลขอ signed URL (มีแคช) ไม่เก็บไฟล์เป็น base64 ในตาราง
รูปพนักงานบีบเป็น WebP ก่อนอัปโหลด (`src/lib/employeePhoto.ts`)

**4.5 เครื่องสแกนหน้า (เฉพาะ ENSEPro)**
เครื่อง → relay สาธารณะ (`facescan-relay/`) → Edge Function `facescan-adms` (ตั้ง `verify_jwt = false` ใน `config.toml`
เพราะเครื่องไม่มี JWT จึงตรวจเลขเครื่อง SN เองและปฏิเสธเครื่องที่ไม่รู้จักหรือถูกปิด) → บันทึกการสแกน
ส่วนนี้จะถูกเปลี่ยนเป็นการดึงจาก API ของผู้ให้บริการรายใหม่ ไม่ต้องก๊อปไปโปรเจกต์อื่น

**4.6 Deploy**
push เข้า `main` → Vercel build และเผยแพร่เอง (หน้าเว็บ) ส่วน **schema และ Edge Functions ไม่ได้ deploy ตามไปเอง**
ต้องรัน migration กับ deploy functions ที่ Supabase แยกต่างหาก (ดู `scripts/migrate/deploy-functions.ps1`)

## 5. หลักการที่ใช้ (เอาไปใช้ต่อได้)

1. **Schema อยู่ใน repo** ทุกการเปลี่ยนฐานข้อมูลเป็นไฟล์ใน `supabase/migrations/` สร้างโปรเจกต์ใหม่ได้ด้วยการรันซ้ำ
2. **RLS ทุกตาราง** เปิด RLS ตั้งแต่สร้างตาราง ตั้งนโยบายแยกตามบทบาทด้วย `has_role(auth.uid(), 'role')` (ฟังก์ชัน `SECURITY DEFINER`
   เพื่อไม่ให้นโยบายวนอ่านตาราง `user_roles` ซ้ำ)
3. **บทบาทแยกตาราง** เก็บบทบาทใน `user_roles` ไม่ใส่ในตารางโปรไฟล์ที่ผู้ใช้แก้ได้เอง
4. **service role key อยู่ใน Edge Function เท่านั้น** หน้าเว็บมีแต่ publishable key
5. **Edge Function ตรวจสิทธิ์ผู้เรียกเองทุกครั้ง** อย่าเชื่อ body ที่ส่งมา ถ้าปิด `verify_jwt` ต้องมีวิธียืนยันตัวตนอย่างอื่นแทน
6. **ไฟล์ใช้ bucket private + signed URL** ห้ามใช้ bucket public กับเอกสารบุคคล
7. **ข้อมูลอ่อนไหวแยกออกจากตารางที่อ่านบ่อย** (เช่น view `employee_private`) ให้ RLS ของส่วนที่อ่อนไหวเข้มกว่า
8. **ทำให้ฐานข้อมูลช้าได้อย่างปลอดภัย** แพลนฟรีมี timeout 504 ได้ ใช้ `usePageQuery` / `withRetry` (`src/lib/retry.ts`), ดึงแบบขนาน,
   อัปเดตหน้าจอแบบ optimistic แล้วค่อย refetch แบบ debounce (ดูตัวอย่างใน `EmployeeContext.tsx`)
9. **Realtime รวม channel เดียว** ผ่าน `realtimeBus.ts` กันชน limit ของ connection
10. **ข้อมูลธุรกิจที่มีค่าต้องมี backup นอกแพลตฟอร์ม** แพลนฟรีไม่มี backup ให้

## 6. ข้อควรรู้และกับดักที่เคยเจอ

- ตรวจ type ต้องใช้ `npx tsc -p tsconfig.app.json --noEmit` (`tsc` เปล่า ๆ ที่ root ไม่ตรวจอะไรเลย)
- Dev server ใช้พอร์ต 8080 ตาม `vite.config.ts` ถ้าชนจะขยับเป็น 8081
- ตารางพนักงานใช้คอลัมน์ข้อความแบบ `NOT NULL DEFAULT ''` ตอน insert ห้ามส่ง `null`
- ลบพนักงานแล้วเลข `face_scan_id` หาย กู้ได้จากการซิงก์เครื่องสแกนเท่านั้น
- สคริปต์ `.ps1` ที่มีภาษาไทยต้องบันทึกเป็น UTF-8 **มี BOM** และให้รันด้วย PowerShell ไม่ใช่ cmd
- รูปที่อัปโหลดผ่าน Lovable รุ่นใหม่ อาจอยู่ใน storage ของ Lovable เท่านั้น (มีไฟล์ `*.asset.json`) พอย้ายออกจะแสดงไม่ได้
  ต้องดึงไฟล์มาไว้ใน `src/assets` แล้ว import ตรง ๆ
- `src/integrations/supabase/client.ts` มีหัวคอมเมนต์ "generated" จากยุค Lovable แต่ตอนนี้แก้เองได้ และ
  `previewAuthStorage.ts` ก็เป็นของยุค Lovable preview ตรวจก่อนว่าจำเป็นไหมเมื่อก๊อปไปโปรเจกต์ใหม่
- Supabase แพลนฟรี: pause ถ้าไม่ใช้ 7 วัน, ไม่มี backup อัตโนมัติ, มี timeout/limit ของ Realtime และ Storage

## 7. เช็กลิสต์เริ่มโปรเจกต์ใหม่จากต้นแบบนี้

ติ๊กทีละข้อ ข้อที่เป็น `[!]` คือจุดที่พลาดแล้วเสี่ยงข้อมูลรั่วหรือข้อมูลหาย

### A. เตรียมบัญชี

- [ ] บัญชี GitHub (สร้าง repo ใหม่ ตัดสินใจก่อนว่า **public หรือ private**)
- [ ] บัญชี Supabase สร้างโปรเจกต์ใหม่ เลือกภูมิภาคใกล้ผู้ใช้ (ไทย: Singapore)
- [ ] บัญชี Vercel (ถ้าแยกลูกค้า แยกบัญชี/ทีมต่อกัน)
- [ ] โดเมน และที่ที่จัดการ DNS (ถ้าอีเมลของโดเมนอยู่ที่อื่น **อย่าย้าย nameserver โดยไม่เช็กเรคคอร์ด MX/SPF/DKIM ก่อน**)

### B. สร้าง repo

- [ ] ก๊อปโครงจาก ENSEPro แล้วตัดส่วนเฉพาะธุรกิจออก: `facescan-*`, `src/pages` ที่เป็นเรื่อง HR, migrations ที่เกี่ยวกับ HR
      (เก็บเฉพาะ auth/roles/ฐานที่ใช้ร่วม)
- [ ] ตั้งชื่อแอป, `index.html`, ไอคอน/โลโก้, ข้อความในหน้า Login
- [ ] ลบ `.env` เก่า ลบ ref โปรเจกต์เก่าใน `supabase/config.toml`, scripts ที่ hardcode ref, workflow
- [ ] `[!]` ค้นหาคำว่า `ensepro`, `ykakcneaozadkzreypag`, `typckluzuzpxznrlrprq` ทั้ง repo ให้เหลือศูนย์
- [ ] `npm i` แล้วเช็ก `npx tsc -p tsconfig.app.json --noEmit` และ `npm test` ผ่านก่อนเริ่มต่อยอด

### C. ตั้งค่า Supabase

- [ ] เก็บรหัสผ่านฐานข้อมูลไว้ใน password manager (ไม่ใส่ใน repo)
- [ ] ตั้งค่า Auth: ปิดการสมัครเองถ้าเป็นระบบภายในองค์กร, ตัดสินใจเรื่องยืนยันอีเมล (ถ้าล็อกอินด้วย username + อีเมลภายใน ต้องปิดการยืนยัน)
- [ ] รัน migrations ทั้งหมดตามลำดับ (`supabase db push` หรือสคริปต์ใน `scripts/migrate/`)
- [ ] `[!]` ตรวจว่าทุกตารางใน schema `public` **เปิด RLS** (Dashboard → Database → Tables ต้องไม่มีป้าย "RLS disabled") และ
      ทดสอบด้วยบัญชีผู้ใช้ธรรมดาว่าอ่านข้อมูลคนอื่นไม่ได้
- [ ] สร้าง Storage bucket ทั้งหมดเป็น **private** พร้อมนโยบาย
- [ ] สร้างบัญชีแอดมินคนแรก + แถวใน `user_roles`
- [ ] Deploy Edge Functions ที่ใช้จริงเท่านั้น (ไม่ deploy เครื่องมือใช้ครั้งเดียวอย่าง `reset-all-passwords`)
- [ ] `[!]` ฟังก์ชันที่ตั้ง `verify_jwt = false` ต้องมีการยืนยันตัวตนทางอื่นในโค้ดเสมอ

### D. หน้าเว็บ

- [ ] ใส่ `.env`: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SUPABASE_PROJECT_ID` (ค่าสาธารณะเท่านั้น)
- [ ] สร้าง `src/integrations/supabase/types.ts` ใหม่จาก schema จริง: `npx supabase gen types typescript --project-id <ref> > src/integrations/supabase/types.ts`
- [ ] `[!]` ค้นโค้ดว่าไม่มี `service_role` / `sb_secret_` / `sbp_` อยู่ใน `src/` หรือไฟล์ที่ commit
- [ ] ทดสอบ `npm run dev` ล็อกอินได้ อ่าน/เขียนข้อมูลได้ อัปโหลดไฟล์ได้

### E. Deploy

- [ ] Vercel: import repo, ตั้ง Framework เป็น Vite, ไม่ต้องใส่ env vars ถ้าใช้ `.env` ใน repo
      (หรือย้ายไปตั้งใน Vercel ถ้า repo เป็น private และไม่อยากเก็บ URL ใน repo)
- [ ] `vercel.json` มี rewrite ไป `index.html` (กัน refresh แล้ว 404) และ cache header: `/assets/*` แบบ immutable, หน้าอื่น no-cache
- [ ] ผูกโดเมนที่ Vercel แล้วตั้ง DNS ตามที่ Vercel บอก (ถ้าใช้ Cloudflare ตั้งเป็น DNS only)
- [ ] push ขึ้น `main` แล้วเช็กว่า build เขียวและเปิดเว็บจริงได้

### F. งานประจำ (ทำก่อนมีผู้ใช้จริง)

- [ ] ตั้ง GitHub Secrets `SUPABASE_URL`, `SUPABASE_ANON_KEY` แล้วรัน workflow `Supabase keepalive` ด้วยมือหนึ่งครั้งให้เขียว
- [ ] `[!]` รัน backup ครั้งแรกด้วยตัวเอง (`scripts/backup/backup-db.ps1`) และ **ทดสอบกู้คืนบนฐานข้อมูลทดลอง** อย่างน้อยหนึ่งครั้ง
- [ ] ตั้ง Task Scheduler ให้ backup รันทุกสัปดาห์ และเก็บไฟล์ไว้นอก repo
- [ ] ถ้าผู้ใช้ทั่วไปเยอะหรือข้อมูลสำคัญมาก พิจารณาอัปเกรด Supabase เป็นแพลนที่มี backup อัตโนมัติ

### G. ก่อนเปิดใช้จริง

- [ ] ทดสอบด้วยบัญชีทุกบทบาท (admin / hr / manager / employee ...) ว่าเห็นและทำได้เฉพาะที่ควร
- [ ] ทดสอบรีเซ็ตรหัสผ่านและเปลี่ยนอีเมลผ่าน Edge Function
- [ ] เช็กหน้าจอมือถือ (ผู้ใช้ส่วนใหญ่เปิดจากมือถือ)
- [ ] บันทึกใน README ว่า: ใครเป็นเจ้าของบัญชีแต่ละระบบ, วิธีกู้คืน, ใครต่อโดเมน
- [ ] ประกาศให้ผู้ใช้ทราบวันเปิดใช้และช่องทางแจ้งปัญหา

## 8. ส่วนที่เป็นของ ENSEPro เท่านั้น (ไม่ต้องก๊อป)

- โมดูล HR: พนักงาน, เข้างาน, ลา, โอที, กะ, เงินเดือน, สัญญา
- ระบบเครื่องสแกนหน้า: `facescan-relay/`, `facescan-bridge/`, Edge Functions `facescan-*`
- สคริปต์ย้ายจาก Lovable Cloud: `scripts/migrate/` (เก็บไว้เป็นตัวอย่างวิธีย้ายโปรเจกต์ Supabase ข้ามบัญชีได้)
