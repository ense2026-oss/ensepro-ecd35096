#!/usr/bin/env bash
# สร้างไฟล์ SQL สำหรับย้ายฐานข้อมูล ENSEPro จาก Lovable Cloud ไป Supabase ของเราเอง
#
# ใช้กับ "ฐานข้อมูลต้นทางที่กู้จากไฟล์ export ของ Lovable ไว้ใน Docker แล้ว" (ไม่ได้ต่อกับระบบจริง)
#   ./build-migration-files.sh <ชื่อ container> <ชื่อฐานข้อมูล> <โฟลเดอร์ปลายทาง>
# ตัวอย่าง: ./build-migration-files.sh ensepro-src src ./migration-out
#
# ผลลัพธ์ (รันตามลำดับเลขนำหน้าบน Supabase ใหม่):
#   10_schema_public.sql      โครงสร้าง schema public (ตาราง ฟังก์ชัน trigger นโยบาย RLS สิทธิ์)
#   20_data_auth.sql          บัญชีล็อกอิน (auth.users + auth.identities) พร้อมรหัสผ่านแบบ hash
#   30_data_public.sql        ข้อมูลใน schema public ทั้งหมด
#   40_storage_auth_objects.sql   bucket + นโยบายของ Storage + trigger สร้างโปรไฟล์บน auth.users
#   50_realtime.sql           ตารางที่ใช้ Realtime
#   counts.sql / compare-structure.sql   คิวรีตรวจจำนวนแถวและโครงสร้าง (รันที่ปลายทางแล้วเทียบกับ expected_*.txt)
#
# ไม่ย้าย: ไฟล์จริงใน Storage (ต้องคัดลอกแยก), sessions/refresh tokens (ทุกคนต้องล็อกอินใหม่),
#          bucket ชั่วคราวของ Lovable (database_export_*)
set -euo pipefail

C="${1:?container}"; DB="${2:?database}"; OUT="${3:?outdir}"
mkdir -p "$OUT"

psqlq() { docker exec -i "$C" psql -U postgres -d "$DB" -At -v ON_ERROR_STOP=1 "$@"; }
dump()  { docker exec -i "$C" pg_dump -U postgres -d "$DB" "$@"; }

# ตัดบรรทัดที่ผูกกับบทบาทเฉพาะของ Lovable (sandbox_exec*) และ default privileges ของ schema
# (โปรเจกต์ใหม่ปิดการ grant อัตโนมัติไว้ ไม่ให้ตารางใหม่ในอนาคตเปิดให้ anon โดยไม่ตั้งใจ)
# และ CREATE SCHEMA/COMMENT ของ public (โปรเจกต์ใหม่มี schema public อยู่แล้ว)
filter() { sed -E '/sandbox_exec/d; /^ALTER DEFAULT PRIVILEGES/d; /^CREATE SCHEMA public;/d; /^COMMENT ON SCHEMA public/d'; }

echo "10_schema_public.sql"
{
  echo "-- ENSEPro: โครงสร้าง schema public (สร้างโดย build-migration-files.sh)"
  echo "-- โปรเจกต์ Supabase ใหม่ให้สิทธิ์เริ่มต้น (TRUNCATE/REFERENCES/TRIGGER/MAINTAIN) แก่ anon/authenticated/service_role กับตารางที่สร้างใหม่"
  echo "-- ถอนออกก่อนสร้างตาราง เพื่อให้สิทธิ์เหลือเฉพาะที่ต้นทางกำหนดไว้ (ตารางใหม่ในอนาคตต้อง GRANT เอง)"
  echo "ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated, service_role;"
  echo "ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated, service_role;"
  echo "ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon, authenticated, service_role;"
  dump -s -n public --no-owner | filter
} > "$OUT/10_schema_public.sql"

echo "20_data_auth.sql"
{
  echo "-- บัญชีล็อกอิน: ต้องโหลดก่อนข้อมูล public (profiles/user_roles/employees อ้างถึง auth.users)"
  echo "SET session_replication_role = replica;"
  dump -a --column-inserts --rows-per-insert=50 --no-owner -t auth.users -t auth.identities
  echo "SET session_replication_role = DEFAULT;"
} > "$OUT/20_data_auth.sql"

echo "30_data_public.sql"
{
  echo "-- ข้อมูล public ทั้งหมด (ปิด trigger/FK ชั่วคราวระหว่างโหลดด้วย replica mode)"
  echo "SET session_replication_role = replica;"
  dump -a -n public --no-owner
  echo "SET session_replication_role = DEFAULT;"
} > "$OUT/30_data_public.sql"

echo "40_storage_auth_objects.sql"
{
  echo "-- bucket, นโยบาย Storage และ trigger บน auth.users (ต้องรันหลังโหลดข้อมูล เพื่อไม่ให้ trigger ทำงานตอน import)"
  echo "SET search_path = public, extensions;"
  echo "-- buckets"
  psqlq -c "select format('insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values (%L, %L, %L, %L, %L::text[]) on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;', id, name, public, file_size_limit, allowed_mime_types) from storage.buckets where id not like 'database_export%' order by id;"
  echo "-- policies on storage.objects"
  psqlq -c "select format('drop policy if exists %I on storage.objects;', policyname) || E'\n' || format('create policy %I on storage.objects as %s for %s to %s%s%s;', policyname, permissive, cmd, array_to_string(roles, ', '), case when qual is not null then ' using (' || qual || ')' else '' end, case when with_check is not null then ' with check (' || with_check || ')' else '' end) from pg_policies where schemaname='storage' and tablename='objects' order by policyname;"
  echo "-- trigger on auth.users"
  psqlq -c "select 'drop trigger if exists ' || quote_ident(t.tgname) || ' on auth.users;' || E'\n' || pg_get_triggerdef(t.oid) || ';' from pg_trigger t where t.tgrelid='auth.users'::regclass and not t.tgisinternal;"
} > "$OUT/40_storage_auth_objects.sql"

echo "50_realtime.sql"
{
  echo "-- ตารางที่ส่งการเปลี่ยนแปลงผ่าน Realtime"
  echo "DO \$\$ BEGIN"
  psqlq -c "select format(E'  if not exists (select 1 from pg_publication_tables where pubname=''supabase_realtime'' and schemaname=%L and tablename=%L) then alter publication supabase_realtime add table %I.%I; end if;', schemaname, tablename, schemaname, tablename) from pg_publication_tables where pubname='supabase_realtime' order by 1;"
  echo "END \$\$;"
} > "$OUT/50_realtime.sql"

cat > "$OUT/counts.sql" <<'SQL'
-- จำนวนแถวต่อตาราง (public + auth.users/identities + storage.buckets) — รันที่ต้นทางกับปลายทางแล้วเทียบ
select table_schema || '.' || table_name as t,
       (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', table_schema, table_name), false, true, '')))[1]::text::int as n
from information_schema.tables
where table_type = 'BASE TABLE'
  and (table_schema = 'public' or (table_schema, table_name) in (('auth','users'), ('auth','identities')))
order by 1;
SQL

# ค่าที่ควรได้ที่ปลายทาง (apply-to-supabase.ps1 ใช้เทียบอัตโนมัติหลังย้ายเสร็จ)
docker exec -i "$C" psql -U postgres -d "$DB" -At < "$OUT/counts.sql" > "$OUT/expected_counts.txt"
docker exec -i "$C" psql -U postgres -d "$DB" -At < "$(dirname "$0")/compare-structure.sql" > "$OUT/expected_signature.txt"
cp "$(dirname "$0")/compare-structure.sql" "$(dirname "$0")/reset-target.sql" "$OUT/"

ls -la "$OUT"
