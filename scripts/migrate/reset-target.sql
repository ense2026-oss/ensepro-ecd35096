-- ล้างข้อมูลและวัตถุที่ apply-to-supabase.ps1 นำเข้าไว้ในโปรเจกต์ปลายทาง เพื่อซ้อมหรือนำเข้าใหม่
-- !!! ลบทุกอย่างใน schema public และผู้ใช้ทั้งหมดใน auth — ใช้กับโปรเจกต์ปลายทางใหม่เท่านั้น
-- (apply-to-supabase.ps1 -Reset บังคับตรวจ ref โปรเจกต์และให้พิมพ์ยืนยันก่อน)
begin;

drop trigger if exists on_auth_user_created on auth.users;

do $$
declare r record;
begin
  for r in select policyname from pg_policies where schemaname = 'storage' and tablename = 'objects' loop
    execute format('drop policy %I on storage.objects', r.policyname);
  end loop;
  for r in select schemaname, tablename from pg_publication_tables where pubname = 'supabase_realtime' loop
    execute format('alter publication supabase_realtime drop table %I.%I', r.schemaname, r.tablename);
  end loop;
end $$;

set session_replication_role = replica;
delete from auth.identities;
delete from auth.users;
set session_replication_role = default;

drop schema public cascade;
create schema public;
grant usage on schema public to postgres, anon, authenticated, service_role;
grant all on schema public to postgres, service_role;

commit;
