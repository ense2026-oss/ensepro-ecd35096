#!/usr/bin/env bash
# กู้ไฟล์ "Export project data" ของ Lovable (pg_dump แบบ custom) ลงฐานข้อมูลชั่วคราวใน Docker
# เพื่อใช้เป็นต้นทางให้ build-migration-files.sh  (ไม่ได้ต่อกับระบบจริงของ Lovable หรือ Supabase)
#
#   ./restore-export.sh <ไฟล์ .backup ที่แตก zip แล้ว> <ชื่อ container ที่จะสร้าง> [ชื่อฐานข้อมูล=src]
# ตัวอย่าง: ./restore-export.sh /d/Project/000-ENSEPro/Backup/ensepro_YYMMDD.backup ensepro-src2 src
#
# หมายเหตุ: ไฟล์ export เป็น pg_dump 18 (รูปแบบ v1.16) ต้องกู้ด้วย pg_restore 17 ขึ้นไป (image postgres:17 ใช้ได้)
#           error เรื่อง supabase_vault เป็นเรื่องปกติ (ไม่มี extension นี้ใน image ธรรมดา) ไม่กระทบข้อมูลของเรา
set -euo pipefail
FILE="${1:?ไฟล์ .backup}"; C="${2:?ชื่อ container}"; DB="${3:-src}"
[ -f "$FILE" ] || { echo "ไม่พบไฟล์ $FILE"; exit 1; }
docker ps -a --format '{{.Names}}' | grep -qx "$C" && { echo "มี container ชื่อ $C อยู่แล้ว (ลบก่อนด้วย: docker rm -f $C)"; exit 1; }

docker run -d --name "$C" -e POSTGRES_PASSWORD=x postgres:17 >/dev/null
for i in $(seq 1 40); do docker exec "$C" pg_isready -U postgres >/dev/null 2>&1 && break; sleep 1; done
sleep 2
docker exec "$C" psql -U postgres -qc "create database $DB"

# บทบาทที่ dump อ้างถึง (ไม่มีตัวตนใน Postgres ธรรมดา) — สร้างแบบ NOLOGIN ให้ครบ
ROLES="anon authenticated authenticator dashboard_user pgbouncer service_role supabase_admin supabase_auth_admin supabase_etl_admin supabase_functions_admin supabase_read_only_user supabase_realtime_admin supabase_replication_admin supabase_storage_admin sandbox_exec"
EXTRA=$(docker exec -i "$C" pg_restore -f - --schema-only < "$FILE" 2>/dev/null | grep -oE 'sandbox_exec[A-Za-z0-9_]*' | sort -u || true)
for r in $ROLES $EXTRA; do
  docker exec "$C" psql -U postgres -qc "do \$\$ begin if not exists (select 1 from pg_roles where rolname='$r') then create role \"$r\" nologin; end if; end \$\$"
done

echo "กู้ข้อมูล (error เรื่อง supabase_vault ปกติ)..."
docker exec -i "$C" pg_restore -U postgres -d "$DB" --no-owner < "$FILE" 2>"${TMPDIR:-/tmp}/$C.restore.log" || true
echo "จำนวน error ใน log: $(grep -c "error:" "${TMPDIR:-/tmp}/$C.restore.log" || true)  (ดูที่ ${TMPDIR:-/tmp}/$C.restore.log)"
grep "error:" "${TMPDIR:-/tmp}/$C.restore.log" | grep -v -i 'vault' | head -10 || true
docker exec "$C" psql -U postgres -d "$DB" -At -c "select 'auth.users='||count(*) from auth.users" -c "select 'public tables='||count(*) from pg_tables where schemaname='public'"
