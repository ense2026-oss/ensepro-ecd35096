# Web App Stack Blueprint

พิมพ์เขียวโครงสร้างเว็บแอป **ไม่ผูกกับประเภทงาน** (HR, CRM, ERP หรืออะไรก็ได้)
บอกเฉพาะว่าเทคโนโลยีแต่ละตัวทำหน้าที่อะไร เชื่อมกันอย่างไร ใช้กุญแจอะไร และเริ่มโปรเจกต์ใหม่ตามลำดับไหน

ไฟล์นี้เขียนให้ **ก๊อปไปวางในโปรเจกต์ใหม่แล้วใช้ได้เลย** (หรือส่งให้ AI อ่านก่อนเริ่มงาน ดูหัวข้อ 13)
ที่ไหนมี `<ค่าในวงเล็บเหลี่ยม>` คือต้องเปลี่ยนเป็นค่าของโปรเจกต์ตัวเอง

> **กฎเหล็ก:** ถ้า repo เป็นสาธารณะ ห้ามใส่รหัสผ่าน, service role key, secret key (`sb_secret_...`), access token (`sbp_...`),
> connection string หรือ refresh token ลงในไฟล์ใด ๆ ที่ commit ค่าที่ใส่ใน repo ได้มีแค่ URL กับ publishable key ของ Supabase

---

## 1. หลักการ

1. **ไม่มีเซิร์ฟเวอร์ของเราเอง** หน้าเว็บเป็นไฟล์สถิติ ข้อมูลและงานหลังบ้านอยู่บริการสำเร็จรูปทั้งหมด
2. **ความปลอดภัยอยู่ที่ฐานข้อมูล** คุมสิทธิ์ด้วย RLS (Row Level Security) ไม่ใช่การซ่อนปุ่มในหน้าเว็บ
3. **schema และโค้ดหลังบ้านอยู่ใน repo** สร้างโปรเจกต์ใหม่ซ้ำได้ด้วยการรันไฟล์ที่เก็บไว้
4. **ฐานข้อมูลเก็บ "ข้อมูลและตัวชี้" ไม่เก็บไฟล์ใหญ่** ไฟล์ใหญ่ไปอยู่ที่เก็บไฟล์ (Supabase Storage / Google Drive / self-host) แล้วเก็บแค่ลิงก์หรือ ID
5. **ของที่ต้องใช้สิทธิ์สูงทำที่ Edge Function เท่านั้น** กุญแจลับไม่เคยอยู่ในหน้าเว็บ
6. **ต้องมี backup นอกแพลตฟอร์มเสมอ** อย่าเชื่อว่าแพลนฟรีจะสำรองให้

## 2. ภาพรวม

```mermaid
flowchart LR
    DEV["นักพัฒนา"] -->|git push| GH["GitHub<br/>เก็บโค้ดทั้งหมด"]
    GH -->|build อัตโนมัติ| VC["Vercel<br/>เสิร์ฟหน้าเว็บ"]
    USER["ผู้ใช้"] -->|HTTPS| VC
    DNS["DNS<br/>Cloudflare หรืออื่น ๆ"] -->|ชี้โดเมน| VC

    VC -->|"supabase-js<br/>publishable key + JWT"| SB

    subgraph SB["Supabase"]
        AU["Auth"]
        DB["Postgres + RLS"]
        ST["Storage<br/>ไฟล์เล็ก"]
        EF["Edge Functions<br/>งานสิทธิ์สูง"]
    end

    EF -->|"OAuth หรือ S3 API<br/>กุญแจอยู่ใน secrets"| BIG["ที่เก็บไฟล์ใหญ่<br/>Google Drive / Cloudflare R2 / self-host"]
    VC -.->|"ขอลิงก์ผ่าน Edge Function"| EF
    GA["GitHub Actions<br/>keepalive"] -.-> DB
    BK["สคริปต์ backup<br/>รันบนเครื่องเรา"] -.-> SB
```

## 3. หน้าที่ของแต่ละตัว

| เทคโนโลยี | ทำหน้าที่ | ห้ามทำ |
|---|---|---|
| **GitHub** | เก็บโค้ดหน้าเว็บ, migrations (SQL), Edge Functions, workflow, สคริปต์ | เก็บความลับ (ถ้า repo สาธารณะ), เก็บไฟล์ใหญ่หรือไฟล์ข้อมูลลูกค้า |
| **Vercel** | build และเสิร์ฟหน้าเว็บ (SPA) อัตโนมัติเมื่อ push เข้า `main` | เก็บข้อมูลถาวร, รันงานหลังบ้านที่ต้องใช้กุญแจลับในฝั่งหน้าเว็บ |
| **Supabase Auth** | ล็อกอิน, session (JWT) | เก็บบทบาทในตารางที่ผู้ใช้แก้เองได้ |
| **Supabase Postgres** | ข้อมูลทั้งหมด + RLS | เก็บไฟล์เป็น base64 |
| **Supabase Storage** | ไฟล์ขนาดเล็ก-กลาง (รูป, เอกสารสั้น) ด้วย bucket private | ใช้ bucket public กับเอกสารที่เป็นความลับ |
| **Edge Functions** | งานสิทธิ์สูง: สร้าง/รีเซ็ตบัญชี, เรียก API ภายนอก, ออกลิงก์ไฟล์ใหญ่, รับ webhook | เชื่อ input จากผู้เรียกโดยไม่ตรวจสิทธิ์ |
| **ที่เก็บไฟล์ใหญ่** | PDF/วิดีโอ/ไฟล์ขนาดหลายสิบ MB ขึ้นไป (ดูหัวข้อ 8) | ปล่อยเป็นลิงก์สาธารณะถ้าเป็นข้อมูลภายใน |
| **DNS** | ชี้โดเมนไป Vercel | ย้าย nameserver โดยไม่เช็กเรคคอร์ดอีเมล (MX/SPF/DKIM) |
| **GitHub Actions** | keepalive กันฐานข้อมูลแพลนฟรีหลับ, งานตามเวลาอื่น ๆ | ใส่ secret ในไฟล์ workflow (ใช้ GitHub Secrets) |

## 4. ใครคุยกับใคร ใช้กุญแจอะไร

| จาก → ไป | ช่องทาง | กุญแจ | อยู่ที่ไหน | สาธารณะได้ไหม |
|---|---|---|---|---|
| ผู้ใช้ → Vercel | HTTPS | ไม่มี | | |
| หน้าเว็บ → Supabase | `supabase-js` | **publishable key** (`sb_publishable_...` หรือ anon) + JWT ผู้ใช้ | `.env` (`VITE_...`) | ได้ (ความปลอดภัยอยู่ที่ RLS) |
| หน้าเว็บ → Edge Function | `supabase.functions.invoke` | JWT ผู้ใช้ | ส่งอัตโนมัติ | ได้ |
| Edge Function → Supabase (สิทธิ์สูง) | `supabase-js` | **service role key** | Supabase ใส่ให้ฟังก์ชันเองเป็น env | **ห้าม** |
| Edge Function → Google Drive | OAuth2 | client id/secret + **refresh token** | `supabase secrets set` | **ห้าม** |
| Edge Function → R2 / MinIO | S3 API | access key / secret key | `supabase secrets set` | **ห้าม** |
| GitHub Actions → Supabase | REST | publishable key | GitHub Secrets | ไม่ควร |
| เครื่องเรา → Supabase (backup) | `pg_dump` | รหัสผ่าน DB / secret key | เครื่องเรา (เข้ารหัส) ไม่ commit | **ห้าม** |
| เครื่องเรา → Supabase (deploy functions) | Supabase CLI | access token (`sbp_...`) | ตัวแปรสภาพแวดล้อมชั่วคราว | **ห้าม** |

กฎจำง่าย: **ค่าที่ขึ้นต้น `VITE_` ถูกฝังในหน้าเว็บ ทุกคนอ่านได้** อย่าเอาความลับไปใส่

## 5. โครงโฟลเดอร์มาตรฐาน

```
<ชื่อโปรเจกต์>/
├─ src/
│  ├─ main.tsx, App.tsx            จุดเริ่มต้น + router
│  ├─ pages/                       หน้าต่าง ๆ
│  ├─ components/                  คอมโพเนนต์ (เช่น shadcn/ui)
│  ├─ contexts/                    state กลาง: AuthContext, PermissionsContext
│  ├─ hooks/                       data fetching, retry
│  ├─ lib/                         ตัวช่วยทั่วไป
│  └─ integrations/supabase/       client.ts + types.ts (สร้างจาก schema)
├─ supabase/
│  ├─ config.toml                  project_id + verify_jwt รายฟังก์ชัน
│  ├─ migrations/                  SQL เรียงตามเวลา: 0001_..., 0002_...
│  └─ functions/<ชื่อ>/index.ts    Edge Functions
├─ .github/workflows/keepalive.yml
├─ scripts/backup/                 สคริปต์สำรองข้อมูลลงเครื่อง
├─ docs/                           เอกสารนี้ + ข้อมูลเฉพาะโปรเจกต์
├─ vercel.json                     rewrite + cache header
├─ .env                            VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY
└─ .gitignore                      ต้องมี .env.local, *.backup, backup/, secrets
```

เทคโนโลยีหน้าเว็บที่ใช้ได้ผล: Vite + React + TypeScript + Tailwind + shadcn/ui + react-router + TanStack Query + zod
(เปลี่ยนได้ตามชอบ หลักการเชื่อมต่อด้านล่างไม่เปลี่ยน)

## 6. โค้ดตั้งต้นที่ใช้ได้ทันที

### 6.1 ฝั่งหน้าเว็บ: `.env` และ client

```env
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=<sb_publishable_...>
```

```ts
// src/integrations/supabase/client.ts
import { createClient } from "@supabase/supabase-js";
import type { Database } from "./types";

export const supabase = createClient<Database>(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  { auth: { persistSession: true, autoRefreshToken: true } },
);
```

สร้าง type จาก schema จริง: `npx supabase gen types typescript --project-id <project-ref> > src/integrations/supabase/types.ts`

### 6.2 ฝั่งฐานข้อมูล: ผู้ใช้ บทบาท และสิทธิ์พื้นฐาน

ไฟล์ migration แรกที่ควรมีในทุกโปรเจกต์ (`supabase/migrations/0001_base_auth.sql`):

```sql
create type public.app_role as enum ('admin', 'user');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  created_at timestamptz not null default now()
);

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null,
  unique (user_id, role)
);

alter table public.profiles   enable row level security;
alter table public.user_roles enable row level security;

-- SECURITY DEFINER เพื่อให้นโยบาย RLS เรียกได้โดยไม่วนอ่านตาราง user_roles ซ้ำ
create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;

create policy "profiles_select_own_or_admin" on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.has_role(auth.uid(), 'admin'));

create policy "profiles_update_own" on public.profiles
  for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

create policy "user_roles_select_own_or_admin" on public.user_roles
  for select to authenticated
  using (user_id = auth.uid() or public.has_role(auth.uid(), 'admin'));
-- ตั้งใจไม่มีนโยบาย insert/update/delete บน user_roles:
-- การให้หรือถอนบทบาททำผ่าน Edge Function (service role) เท่านั้น

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id) values (new.id);
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ใช้กับ GitHub Actions keepalive (ไม่คืนข้อมูลใด ๆ)
create or replace function public.app_ping()
returns integer language sql stable security definer set search_path = public as $$ select 1 $$;
grant execute on function public.app_ping() to anon, authenticated;
```

**ทุกตารางที่เพิ่มต่อจากนี้ต้อง:** `enable row level security` + ตั้ง policy ทันที ตารางที่เปิด RLS แต่ไม่มี policy จะไม่มีใครเข้าถึงได้ (ปลอดภัยไว้ก่อน)

สร้างแอดมินคนแรก: สร้างผู้ใช้ที่ Dashboard → Authentication แล้วรัน SQL ครั้งเดียวใน SQL Editor
`insert into public.user_roles (user_id, role) values ('<uuid ของผู้ใช้>', 'admin');`

### 6.3 Edge Function ตัวอย่าง: งานแอดมินที่ตรวจสิทธิ์ถูกต้อง

```ts
// supabase/functions/admin-example/index.ts
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Missing Authorization header" }, 401);

    const url = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    // 1) ยืนยันตัวผู้เรียกด้วย JWT ของเขาเอง
    const caller = createClient(url, anonKey, { global: { headers: { Authorization: authHeader } } });
    const { data: { user }, error } = await caller.auth.getUser();
    if (error || !user) return json({ error: "Invalid session" }, 401);

    // 2) ตรวจบทบาทจากฐานข้อมูล ไม่เชื่อค่าที่ client ส่งมา
    const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data: isAdmin } = await admin
      .from("user_roles").select("id").eq("user_id", user.id).eq("role", "admin").maybeSingle();
    if (!isAdmin) return json({ error: "Forbidden" }, 403);

    // 3) ทำงานที่ต้องใช้สิทธิ์สูงตรงนี้
    const body = await req.json();
    return json({ ok: true, received: body });
  } catch (e) {
    console.error(e);
    return json({ error: "Internal error" }, 500);
  }
});
```

Deploy: `npx supabase functions deploy admin-example --project-ref <project-ref>`
ฟังก์ชันที่ต้องเปิดให้ระบบภายนอกเรียกโดยไม่มี JWT ให้ตั้ง `verify_jwt = false` ใน `supabase/config.toml` **แล้วต้องมีการยืนยันตัวตนอย่างอื่นในโค้ดเสมอ**
(เช่น secret token ใน header ที่เก็บใน `supabase secrets`)

### 6.4 Deploy ฝั่ง Vercel: `vercel.json`

```json
{
  "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }],
  "headers": [
    {
      "source": "/assets/(.*)",
      "headers": [{ "key": "Cache-Control", "value": "public, max-age=31536000, immutable" }]
    },
    {
      "source": "/((?!assets/).*)",
      "headers": [{ "key": "Cache-Control", "value": "no-cache, no-store, must-revalidate" }]
    }
  ]
}
```

rewrite กัน refresh แล้วขึ้น 404, cache header ทำให้ไฟล์ที่มีแฮชในชื่อแคชได้ตลอด แต่หน้า `index.html` โหลดใหม่ทุกครั้ง

### 6.5 Keepalive: กัน Supabase แพลนฟรีถูก pause

แพลนฟรี pause โปรเจกต์ที่ไม่มีการใช้งานราว 7 วัน (ตรวจเงื่อนไขล่าสุดที่หน้า pricing) ตั้ง GitHub Secrets `SUPABASE_URL` และ `SUPABASE_ANON_KEY`
(ใช้ publishable key) แล้วสร้าง `.github/workflows/keepalive.yml`:

```yaml
name: Supabase keepalive
on:
  schedule:
    - cron: "17 3 */2 * *"   # ทุก 2 วัน หลีกเลี่ยงนาทีที่ 00 ที่คิวแน่น
  workflow_dispatch: {}
permissions: {}
jobs:
  ping:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    steps:
      - name: Ping
        env:
          SUPABASE_URL: ${{ secrets.SUPABASE_URL }}
          SUPABASE_ANON_KEY: ${{ secrets.SUPABASE_ANON_KEY }}
        run: |
          set -euo pipefail
          code=$(curl -sS -o /dev/null -w '%{http_code}' --retry 3 --retry-delay 10 --max-time 30 \
            -X POST "${SUPABASE_URL%/}/rest/v1/rpc/app_ping" \
            -H "apikey: ${SUPABASE_ANON_KEY}" \
            -H "Authorization: Bearer ${SUPABASE_ANON_KEY}" \
            -H "Content-Type: application/json" -d '{}')
          echo "HTTP ${code}"
          [ "${code}" = "200" ] || { echo "::error::Supabase ตอบ ${code}"; exit 1; }
```

หลังสร้างให้กด Run workflow ด้วยมือหนึ่งครั้งเพื่อยืนยันว่าเขียว (GitHub จะปิด schedule ของ repo ที่ไม่มีกิจกรรมนาน 60 วัน ต้องเปิดใหม่ถ้าโดน)

## 7. การจัดการไฟล์ 3 ระดับ

| ระดับ | ขนาดโดยประมาณ | เก็บที่ | ตัวอย่าง |
|---|---|---|---|
| เล็ก | ไม่เกินไม่กี่ MB | **Supabase Storage** (bucket private) | รูปโปรไฟล์ ลายเซ็น ไฟล์แนบสั้น ๆ |
| กลาง-ใหญ่ | หลายสิบ MB ขึ้นไป หรือจำนวนไฟล์เยอะ | **Google Drive** หรือ **self-host / R2** (หัวข้อ 8) | PDF สัญญา เอกสารสแกน วิดีโอ |
| ต้องเก็บถาวรนอกระบบ | ทุกขนาด | backup ลงเครื่อง/ไดรฟ์ภายนอก | ไฟล์สำรองฐานข้อมูล |

ข้อจำกัดแพลนฟรีของ Supabase ที่ต้องรู้ก่อนเลือก (ตัวเลขเปลี่ยนได้ ตรวจที่หน้า pricing ก่อนตัดสินใจ):
พื้นที่ฐานข้อมูลและ Storage มีเพดานต่ำ (ระดับร้อย MB ถึง ~1 GB) และมีเพดานขนาดต่อไฟล์ ถ้าจะเก็บเอกสารเยอะให้ใช้ระดับกลาง-ใหญ่ตั้งแต่ต้น

**ไฟล์ใน Supabase Storage:** ใช้ bucket `private` + `createSignedUrl` ตอนแสดงผล เก็บ **path** ในตาราง ไม่เก็บ URL
(URL หมดอายุ) บีบรูปเป็น WebP ฝั่งหน้าเว็บก่อนอัปโหลด

## 8. เอกสารขนาดใหญ่: Google Drive หรือ self-host

หลักเดียวกันทุกทาง: **ฐานข้อมูลเก็บ metadata ส่วนไฟล์จริงอยู่ที่อื่น และผู้ใช้ได้ลิงก์ผ่านระบบตรวจสิทธิ์ของเรา**

ตาราง metadata ที่ใช้ได้กับทุกที่เก็บ:

```sql
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  storage_kind text not null check (storage_kind in ('supabase', 'gdrive', 's3')),
  storage_ref text not null,           -- path / Drive file ID / object key
  mime_type text,
  size_bytes bigint,
  created_at timestamptz not null default now()
);
alter table public.documents enable row level security;
create policy "documents_select_owner_or_admin" on public.documents
  for select to authenticated
  using (owner_id = auth.uid() or public.has_role(auth.uid(), 'admin'));
create policy "documents_insert_own" on public.documents
  for insert to authenticated with check (owner_id = auth.uid());
```

### 8.1 ทางเลือก A: Google Drive (ง่ายที่สุด ฟรี 15 GB ต่อบัญชี)

เหมาะเมื่อ: เอกสารไม่มาก, เจ้าของระบบใช้ Gmail/Drive อยู่แล้ว, อยากเปิดดูไฟล์ใน Drive ได้ตรง ๆ

```
ผู้ใช้ → หน้าเว็บ → Edge Function (ตรวจสิทธิ์ผ่านตาราง documents)
                      → Google Drive API (ใช้ refresh token ของบัญชีเจ้าของ)
                      → ส่งไฟล์กลับ (stream) หรือรับไฟล์ที่อัปโหลดไปวางในโฟลเดอร์ที่กำหนด
```

ขั้นตอนตั้งค่า:
1. Google Cloud Console → สร้างโปรเจกต์ → เปิด **Google Drive API**
2. OAuth consent screen → ใช้ scope **`https://www.googleapis.com/auth/drive.file`** (เข้าถึงเฉพาะไฟล์ที่แอปสร้างเอง ไม่ใช่ทั้ง Drive)
3. สร้าง OAuth client (Web) เอา client id/secret แล้วทำ flow ขอสิทธิ์ครั้งเดียวด้วยบัญชีเจ้าของ เพื่อได้ **refresh token**
4. เก็บ 3 ค่านี้ใน Supabase secrets ห้ามลง repo:
   `npx supabase secrets set GOOGLE_CLIENT_ID=... GOOGLE_CLIENT_SECRET=... GOOGLE_REFRESH_TOKEN=... --project-ref <project-ref>`
5. สร้างโฟลเดอร์เฉพาะใน Drive เก็บ folder ID ไว้ใน secret `DRIVE_FOLDER_ID`
6. Edge Function `drive-upload` / `drive-download`: ตรวจ JWT → ตรวจสิทธิ์จากตาราง `documents` → แลก refresh token เป็น access token → เรียก Drive API

ข้อควรระวัง:
- **ถ้า OAuth consent screen อยู่สถานะ "Testing" refresh token จะหมดอายุใน 7 วัน** ต้องเปลี่ยนเป็น "In production" (ใช้ scope `drive.file` ไม่ต้องผ่านการตรวจสอบแบบเข้มของ Google)
- Service account **ไม่มีพื้นที่เก็บของตัวเอง** บน Gmail ส่วนตัว ถ้าจะใช้ต้องเป็น Shared Drive ของ Google Workspace ถ้าเป็น Gmail ธรรมดาให้ใช้ OAuth ตามข้างบน
- อย่าตั้งไฟล์เป็น "ทุกคนที่มีลิงก์" ถ้าเป็นข้อมูลภายใน ให้ผ่าน Edge Function เสมอ
- โควตา Drive API มีจำกัด ไม่เหมาะกับระบบที่โหลดไฟล์ถี่ ๆ จากผู้ใช้จำนวนมาก

### 8.2 ทางเลือก B: self-host / S3-compatible (คุมเองทั้งหมด)

เหมาะเมื่อ: ไฟล์เยอะ/ใหญ่, ต้องการเก็บในเซิร์ฟเวอร์ของตัวเอง หรือข้อมูลห้ามออกนอกประเทศ/องค์กร

| ตัวเลือก | ลักษณะ | หมายเหตุ |
|---|---|---|
| **Cloudflare R2** | S3-compatible แบบ managed ไม่คิดค่า egress | ไม่ใช่ self-host แท้ แต่ดูแลน้อยที่สุด มีโควตาฟรีระดับหนึ่ง |
| **MinIO** บน VPS | S3-compatible self-host | ต้องดูแลเซิร์ฟเวอร์, SSL, backup, อัปเดตเอง |
| **Nextcloud** บน VPS | ที่เก็บไฟล์ + หน้าจัดการไฟล์ให้คนใช้ | เหมาะเมื่อต้องการให้คนเปิดดูไฟล์ในระบบแยกด้วย |

```
ผู้ใช้ → หน้าเว็บ → Edge Function (ตรวจสิทธิ์ผ่านตาราง documents)
                      → ออก presigned URL อายุสั้น (เช่น 5 นาที) ของ S3 API
ผู้ใช้ ←→ ดาวน์โหลด/อัปโหลดไฟล์ตรงกับที่เก็บด้วย URL นั้น (ไฟล์ไม่ผ่านฟังก์ชัน ประหยัดและเร็ว)
```

ขั้นตอนย่อ: สร้าง bucket private → สร้าง access key สิทธิ์เฉพาะ bucket → เก็บ key ใน `supabase secrets` → Edge Function ใช้ AWS SDK/S3 client ออก presigned URL →
ตั้ง CORS ของ bucket ให้รับเฉพาะโดเมนเว็บของเรา

ถ้า self-host เอง ต้องมีเพิ่ม: ไฟร์วอลล์ (เปิดเฉพาะพอร์ตที่จำเป็น), HTTPS, backup ของดิสก์ไปอีกที่, แผนอัปเดตความปลอดภัย

### 8.3 เลือกทางไหนดี

| สถานการณ์ | แนะนำ |
|---|---|
| เริ่มต้น เอกสารไม่กี่ร้อยไฟล์ ไม่อยากดูแลเซิร์ฟเวอร์ | Google Drive (8.1) |
| ไฟล์เยอะ อยากได้ราคาคาดเดาได้และเร็ว | Cloudflare R2 (8.2) |
| ข้อมูลห้ามออกนอกองค์กร / มี VPS อยู่แล้ว | MinIO หรือ Nextcloud (8.2) |
| รูปเล็กและไฟล์แนบสั้น ๆ | Supabase Storage (หัวข้อ 7) ไม่ต้องใช้ทางอื่น |

## 9. ลำดับเริ่มโปรเจกต์ใหม่ (ทำตามนี้ทีละเฟส)

**เฟส 0: บัญชี**
- [ ] GitHub, Supabase, Vercel (เจ้าของคนเดียวกันหรือทีมเดียวกัน) และโดเมน/DNS
- [ ] ตัดสินใจ repo **public หรือ private** (ถ้า private ก็ตั้ง env vars บน Vercel ได้ตามปกติ)
- [ ] รหัสผ่านทุกตัวเก็บใน password manager

**เฟส 1: repo และหน้าเว็บ**
- [ ] สร้าง repo, `npm create vite@latest` (React + TS), ติดตั้ง `@supabase/supabase-js`
- [ ] วางโครงโฟลเดอร์ตามหัวข้อ 5, ใส่ `.gitignore` (ต้องกัน `.env.local`, `*.backup`, `backup/`)
- [ ] ใส่ `vercel.json` (6.4)

**เฟส 2: Supabase**
- [ ] สร้างโปรเจกต์ (ภูมิภาคใกล้ผู้ใช้: ไทย → Singapore)
- [ ] วาง `0001_base_auth.sql` (6.2) แล้วรันผ่าน SQL Editor หรือ `npx supabase db push`
- [ ] ตั้ง Auth: ปิดสมัครเองถ้าเป็นระบบปิด, เลือกวิธียืนยันตัวตน
- [ ] สร้างผู้ใช้คนแรก + ใส่บทบาท admin
- [ ] ใส่ `.env` (URL + publishable key) แล้ว generate types
- [ ] **ตรวจว่าทุกตารางเปิด RLS** และลองด้วยบัญชีผู้ใช้ธรรมดาว่าอ่านข้อมูลคนอื่นไม่ได้

**เฟส 3: เชื่อม Vercel**
- [ ] Import repo เข้า Vercel (Framework: Vite) → push `main` แล้วเว็บขึ้นเอง
- [ ] ผูกโดเมน ตั้ง DNS ตามที่ Vercel บอก (ถ้าใช้ Cloudflare ให้เป็น DNS only / เมฆเทา)
- [ ] ล็อกอินบนเว็บจริงได้

**เฟส 4: งานประจำ**
- [ ] ตั้ง keepalive (6.5) และกดรันทดสอบให้เขียว
- [ ] ทำ backup ครั้งแรกและ **ทดสอบกู้คืนบนฐานข้อมูลทดลอง** (หัวข้อ 10)
- [ ] ตั้งเวลา backup อัตโนมัติ

**เฟส 5: ไฟล์ (ถ้ามี)**
- [ ] ไฟล์เล็ก: สร้าง bucket private + policy ใน Storage
- [ ] ไฟล์ใหญ่: ตั้ง Drive หรือ R2/self-host ตามหัวข้อ 8 + ตาราง `documents`

**เฟส 6: ก่อนเปิดใช้จริง**
- [ ] ทดสอบทุกบทบาท, ทดสอบมือถือ
- [ ] `grep` ทั้ง repo หา `service_role`, `sb_secret_`, `sbp_`, `refresh_token`, รหัสผ่าน ต้องไม่เจอค่าจริง
- [ ] เขียน README: ใครเป็นเจ้าของบัญชีไหน, กู้คืนอย่างไร, ต่อโดเมนที่ไหน

## 10. Backup และกู้คืน (ขั้นต่ำที่ต้องมี)

แพลนฟรีของ Supabase **ไม่มี backup อัตโนมัติ** ขั้นต่ำที่ควรทำ:

1. **ฐานข้อมูล:** `pg_dump` ผ่าน connection string แบบ Session pooler ลงไฟล์ในเครื่อง (ทั้ง schema `public`, `auth`, `storage`) เก็บหลายชุดย้อนหลัง
   รันด้วย Docker ได้ไม่ต้องลง PostgreSQL: `docker run --rm -e DBURL postgres:17 pg_dump "$DBURL" -Fc --no-owner -n public -n auth -n storage ...`
2. **ไฟล์ใน Storage:** สคริปต์ที่ list และดาวน์โหลดทุก bucket ด้วย secret key (เพิ่มเฉพาะไฟล์ใหม่)
3. **ไฟล์ใน Drive/R2/self-host:** มี backup ของตัวเองแยก (Drive ไม่ใช่ backup ของ Drive)
4. **ทดสอบกู้คืนจริง** บนฐานข้อมูลทดลอง backup ที่ไม่เคยกู้คืนยังไม่นับว่ามี backup
5. เก็บไฟล์ backup **นอก repo** และเข้ารหัสถ้าข้อมูลมีความอ่อนไหว

อัปเกรดเป็นแพลนที่มี backup อัตโนมัติเมื่อข้อมูลสำคัญมากหรือมีผู้ใช้จริงจำนวนมาก

## 11. ข้อจำกัด/กับดักที่พบบ่อย

- **Vercel Hobby (ฟรี)** ตามเงื่อนไขของ Vercel ใช้ได้สำหรับงานส่วนตัวที่ไม่ใช่เชิงพาณิชย์ ถ้าเป็นงานของบริษัทหรือรับรายได้ ให้ตรวจเงื่อนไขล่าสุดและพิจารณาแพลน Pro
- **Supabase ฟรี:** pause เมื่อไม่ใช้ ไม่มี backup อัตโนมัติ มี timeout/limit ของ Realtime และ Storage ได้ รองรับ 504 ในฝั่งหน้าเว็บด้วย retry
- **ไฟล์ migration ต้องไม่แก้ย้อนหลัง** ถ้าจะแก้ schema ให้เพิ่มไฟล์ใหม่
- **migrations และ Edge Functions ไม่ได้ deploy ตามการ push ไป `main`** Vercel build เฉพาะหน้าเว็บ ส่วน schema/functions ต้องรันแยก (ดูว่าจะอัตโนมัติผ่าน GitHub Actions หรือรันมือ แต่ต้องมีขั้นตอนที่จดไว้)
- **อย่าใช้ `auth.updateUser` เปลี่ยนอีเมล/รหัสผ่านของคนอื่น** ใช้ Edge Function ด้วย service role (admin API)
- **Windows:** สคริปต์ `.ps1` ที่มีภาษาไทยต้องบันทึกเป็น UTF-8 มี BOM และรันด้วย PowerShell
- **repo สาธารณะ:** ทุกอย่างที่เคย commit อยู่ใน history ตลอดไป ถ้าเผลอ commit ความลับ ต้องเปลี่ยน (rotate) กุญแจนั้นทันที ไม่ใช่แค่ลบไฟล์

## 12. คำสั่งที่ใช้บ่อย

```sh
npm run dev                                   # dev server
npm run build                                 # build production
npx tsc -p tsconfig.app.json --noEmit         # ตรวจ type (ชื่อไฟล์ tsconfig ตามโปรเจกต์ที่สร้าง)
npx supabase login
npx supabase link --project-ref <project-ref>
npx supabase db push                          # รัน migrations
npx supabase functions deploy <ชื่อ> --project-ref <project-ref>
npx supabase secrets set KEY=value --project-ref <project-ref>
npx supabase gen types typescript --project-id <project-ref> > src/integrations/supabase/types.ts
```

## 13. ใช้ไฟล์นี้กับ AI (ก๊อปไปวางตอนเริ่มโปรเจกต์ใหม่)

```text
อ่านไฟล์ docs/STACK-BLUEPRINT.md ก่อน แล้วสร้างโครงโปรเจกต์ใหม่ตามนั้น:
- ชื่อโปรเจกต์: <ชื่อ>
- ประเภทงาน: <อธิบายสั้น ๆ ว่าแอปทำอะไร ใครใช้>
- บทบาทผู้ใช้: <เช่น admin, staff, customer>
- มีไฟล์เอกสารใหญ่ไหม: <ไม่มี / Google Drive / R2 / self-host>
- โดเมน: <โดเมน>
ทำทีละเฟสตามหัวข้อ 9 หยุดถามผมก่อนทำสิ่งที่ส่งผลภายนอก
(สร้างบัญชี, ตั้ง secret, deploy, push) ห้ามใส่ความลับลงในไฟล์ใด ๆ ใน repo
```
