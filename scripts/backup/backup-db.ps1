# สำรองฐานข้อมูล Supabase (โปรเจกต์ ensepro) เป็นไฟล์ .backup ลงดิสก์ในเครื่อง (นอก repo)
#
#   .\backup-db.ps1                      ถามรหัสผ่าน/connection string ตอนรัน (ไม่เก็บไว้)
#   .\backup-db.ps1 -SaveCredential      เก็บ connection string แบบเข้ารหัส (Windows DPAPI: ถอดได้เฉพาะ
#                                        ผู้ใช้ Windows คนนี้บนเครื่องนี้) เพื่อให้รันอัตโนมัติรายสัปดาห์ได้
#   .\backup-db.ps1 -Unattended          ไม่ถามอะไร ใช้ค่าที่เก็บไว้ (สำหรับ Task Scheduler)
#
# ต้องมี Docker Desktop เปิดอยู่ (ใช้ pg_dump 17 ใน image postgres:17)
# connection string: Supabase → ปุ่ม Connect → "Session pooler" (พอร์ต 5432) ถ้ารหัสผ่านมี @ ให้เขียนเป็น %40
# ไฟล์ที่ได้มีข้อมูลส่วนบุคคลของพนักงาน — ห้ามอัปโหลด/commit/ส่งต่อ เก็บในไดรฟ์ที่ปลอดภัยเท่านั้น
param(
  [string]$OutDir = "D:\Project\000-ENSEPro\Backup\auto",
  [int]$Keep = 8,
  [switch]$SaveCredential,
  [switch]$Unattended,
  [string]$TestNetwork = "",     # ใช้เฉพาะตอนทดสอบกับฐานข้อมูลจำลองใน Docker
  [switch]$AllowAnyTarget        # ใช้เฉพาะตอนทดสอบ: ข้ามการตรวจว่าเป็นโปรเจกต์ ensepro
)
$ErrorActionPreference = "Stop"
$Ref = "ykakcneaozadkzreypag"
$CredFile = Join-Path $env:USERPROFILE ".ensepro-backup\dburl.xml"

function Die($m) { Write-Host "ผิดพลาด: $m" -ForegroundColor Red; exit 1 }

# --- 1) หา connection string ---
$url = $env:BACKUP_DB_URL
if (-not $url -and (Test-Path $CredFile)) {
  $sec = Import-Clixml $CredFile
  $url = [System.Net.NetworkCredential]::new("", $sec).Password
}
if (-not $url) {
  if ($Unattended) { Die "ยังไม่ได้เก็บ connection string ไว้ (รันด้วย -SaveCredential หนึ่งครั้งก่อน)" }
  $sec = Read-Host "วาง connection string (Session pooler) แล้วกด Enter" -AsSecureString
  $url = [System.Net.NetworkCredential]::new("", $sec).Password
}
$url = $url.Trim()
if (-not $AllowAnyTarget) {
  if ($url -notmatch "^postgres(ql)?://postgres\.$Ref`:[^@\s]+@[a-z0-9-]+\.pooler\.supabase\.com:(5432|6543)/postgres(\?.*)?$") {
    Die "connection string ไม่ใช่ของโปรเจกต์ ensepro ($Ref) หรือรูปแบบไม่ถูก (ต้องเป็นแบบ Session pooler: postgresql://postgres.$Ref`:รหัสผ่าน@...pooler.supabase.com:5432/postgres)"
  }
}
if ($SaveCredential) {
  New-Item -ItemType Directory -Force (Split-Path $CredFile) | Out-Null
  ($url | ConvertTo-SecureString -AsPlainText -Force) | Export-Clixml $CredFile
  Write-Host "เก็บ connection string แบบเข้ารหัสแล้วที่ $CredFile" -ForegroundColor Yellow
}

# --- 2) ตรวจ Docker ---
docker version --format "{{.Server.Version}}" 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) { Die "Docker ไม่ทำงาน (เปิด Docker Desktop ก่อน)" }
New-Item -ItemType Directory -Force $OutDir | Out-Null

# --- 3) dump ---
$name = "ensepro-{0}.backup" -f (Get-Date -Format "yyyyMMdd-HHmm")
$outFile = Join-Path $OutDir $name
Write-Host "กำลังสำรองฐานข้อมูล -> $outFile"
$env:DBURL = $url
try {
  $net = @(); if ($TestNetwork) { $net = @("--network", $TestNetwork) }
  docker run --rm @net -e DBURL -v "${OutDir}:/out" postgres:17 sh -c "pg_dump `"`$DBURL`" -Fc --no-owner -n public -n auth -n storage -f /out/$name"
  if ($LASTEXITCODE -ne 0) { if (Test-Path $outFile) { Remove-Item $outFile -Force }; Die "pg_dump ล้มเหลว (ตรวจรหัสผ่าน/การเชื่อมต่อ)" }
} finally { Remove-Item Env:DBURL -ErrorAction SilentlyContinue }

# --- 4) ตรวจไฟล์ที่ได้ ---
$size = (Get-Item $outFile).Length
$toc = docker run --rm -v "${OutDir}:/out" postgres:17 pg_restore -l "/out/$name" 2>&1
$need = @("TABLE DATA public employees ", "TABLE DATA public attendance_records ", "TABLE DATA auth users ")
$miss = $need | Where-Object { -not ($toc | Select-String -SimpleMatch $_) }
if ($size -lt 100KB -or $miss) {
  Die ("ไฟล์สำรองไม่สมบูรณ์ (ขนาด {0:N0} ไบต์; ไม่พบ: {1}) — อย่าเชื่อถือไฟล์นี้: {2}" -f $size, ($miss -join ", "), $outFile)
}
Write-Host ("สำรองสำเร็จ: {0} ({1:N2} MB) — ตรวจสารบัญไฟล์ผ่าน" -f $name, ($size / 1MB)) -ForegroundColor Green

# --- 5) เก็บเฉพาะ $Keep ไฟล์ล่าสุด ---
$old = Get-ChildItem $OutDir -Filter "ensepro-*.backup" | Sort-Object LastWriteTime -Descending | Select-Object -Skip $Keep
foreach ($f in $old) { Remove-Item $f.FullName -Force; Write-Host "ลบไฟล์สำรองเก่า $($f.Name)" }
