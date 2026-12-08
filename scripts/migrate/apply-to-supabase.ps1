<#
  นำเข้าไฟล์ที่ build-migration-files.sh สร้าง เข้า Supabase โปรเจกต์ใหม่ของ ENSEPro
  ใช้ Docker (image postgres:17) เป็นตัวรัน psql — ไม่ต้องติดตั้ง PostgreSQL ในเครื่อง

  วิธีใช้ (PowerShell):
    .\apply-to-supabase.ps1 -Dir "C:\path\to\migration-out"

  สคริปต์จะถามรหัส/connection string แบบซ่อนตัวอักษร (ไม่แสดงบนจอ ไม่บันทึกลงไฟล์)
  ใช้ "Session pooler" จากปุ่ม Connect ของโปรเจกต์ใหม่ (รองรับ IPv4)
  รูปแบบ: postgresql://postgres.<ref>:<รหัสผ่าน>@aws-?-ap-southeast-1.pooler.supabase.com:5432/postgres

  ความปลอดภัย:
   - ปฏิเสธถ้า connection string ไม่ใช่โปรเจกต์ใหม่ (ref ต้องตรง) กันเผลอยิงใส่ Lovable เดิม
   - ปฏิเสธถ้าปลายทางไม่ว่างเปล่า (มีตารางใน public หรือมีผู้ใช้แล้ว) เว้นแต่ใส่ -AllowNonEmpty
   - แต่ละไฟล์รันเป็น transaction เดียว (-1): ถ้าไฟล์ไหนพัง ไฟล์นั้นถูกย้อนทั้งไฟล์
#>
param(
  [Parameter(Mandatory = $true)][string]$Dir,
  [string]$ExpectedRef = "ykakcneaozadkzreypag",
  [switch]$AllowNonEmpty,
  [switch]$VerifyOnly,          # ไม่นำเข้าอะไร - แค่ตรวจจำนวนแถวและโครงสร้างของปลายทางเทียบกับต้นทาง
  [switch]$Reset,               # ล้างปลายทางก่อนนำเข้า (ลบ public + ผู้ใช้ทั้งหมด) - ต้องพิมพ์ RESET ยืนยัน
  [string]$DockerNetwork = ""   # ใช้ตอนทดสอบกับฐานข้อมูลในเครื่องเท่านั้น
)
$ErrorActionPreference = "Stop"
$Dir = (Resolve-Path $Dir).Path
foreach ($f in "10_schema_public.sql","20_data_auth.sql","30_data_public.sql","40_storage_auth_objects.sql","50_realtime.sql","counts.sql","compare-structure.sql","reset-target.sql","expected_counts.txt","expected_signature.txt") {
  if (-not (Test-Path (Join-Path $Dir $f))) { throw "ไม่พบไฟล์ $f ใน $Dir" }
}

if ($env:ENSEPRO_CONN) {
  # ทางเลือกสำหรับงานอัตโนมัติ/ทดสอบ: ส่งผ่านตัวแปรสภาพแวดล้อม ENSEPRO_CONN
  $conn = $env:ENSEPRO_CONN
} else {
  $secure = Read-Host "วาง connection string (Session pooler) - ตัวอักษรจะไม่แสดง" -AsSecureString
  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try { $conn = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
}
$conn = $conn.Trim()
if ($conn -notmatch [regex]::Escape($ExpectedRef)) { throw "connection string นี้ไม่ใช่โปรเจกต์ใหม่ ($ExpectedRef) - หยุดเพื่อความปลอดภัย" }
if ($conn -notmatch '^postgres(ql)?://([^:]+):(.+)@([^:/@]+):(\d+)/([^?]+)') { throw "รูปแบบ connection string ไม่ถูกต้อง (ต้องเป็น postgresql://user:รหัสผ่าน@host:port/database)" }
$env:PGUSER = [Uri]::UnescapeDataString($Matches[2])
$env:PGPASSWORD = [Uri]::UnescapeDataString($Matches[3])
$env:PGHOST = $Matches[4]
$env:PGPORT = $Matches[5]
$env:PGDATABASE = $Matches[6]
$conn = $null

function Invoke-Psql([string[]]$PsqlArgs) {
  $net = @(); if ($DockerNetwork) { $net = @("--network", $DockerNetwork) }
  # stderr ของโปรแกรมภายนอกใน PowerShell 5.1 ถูกมองเป็น error ได้ -> ปิดการหยุดชั่วคราว แล้วตัดสินจาก exit code แทน
  $prev = $ErrorActionPreference; $ErrorActionPreference = "Continue"
  $env:PGOPTIONS = "--client-min-messages=warning"
  $out = & docker run --rm -i @net -e PGUSER -e PGPASSWORD -e PGHOST -e PGPORT -e PGDATABASE -e PGOPTIONS -v "${Dir}:/in:ro" postgres:17 psql -X -v ON_ERROR_STOP=1 @PsqlArgs
  $code = $LASTEXITCODE
  $ErrorActionPreference = $prev
  if ($code -ne 0) { throw "psql ล้มเหลว (exit $code)" }
  return $out
}

try {
  Write-Host "ตรวจปลายทาง..." -ForegroundColor Cyan
  $probe = Invoke-Psql @("-At", "-c", "select (select count(*) from pg_tables where schemaname='public') || ',' || (select count(*) from auth.users) || ',' || current_setting('server_version')")
  Write-Host "ปลายทาง (ตารางใน public, ผู้ใช้, เวอร์ชัน): $probe"
  $parts = ("$probe").Trim().Split(",")
  if ($VerifyOnly) { $Reset = $false; $AllowNonEmpty = $true }
  if ($Reset) {
    $confirm = Read-Host "จะลบทุกอย่างใน public และผู้ใช้ทั้งหมดของโปรเจกต์ $ExpectedRef - พิมพ์ RESET เพื่อยืนยัน"
    if ($confirm -cne "RESET") { throw "ยกเลิก" }
    Invoke-Psql @("-q", "-f", "/in/reset-target.sql") | Out-Null
    Write-Host "ล้างปลายทางแล้ว" -ForegroundColor Yellow
    $parts = @("0", "0")
  }
  if (($parts[0] -ne "0" -or $parts[1] -ne "0") -and -not $AllowNonEmpty) { throw "ปลายทางไม่ว่างเปล่า - หยุด (ถ้าตั้งใจให้ใส่ -AllowNonEmpty)" }

  if (-not $VerifyOnly) { foreach ($f in "10_schema_public.sql","20_data_auth.sql","30_data_public.sql","40_storage_auth_objects.sql","50_realtime.sql") {
    Write-Host "รัน $f ..." -ForegroundColor Cyan
    Invoke-Psql @("-q", "-1", "-f", "/in/$f") | Out-Null
  } }

  Write-Host "ตรวจจำนวนแถวและโครงสร้าง..." -ForegroundColor Cyan
  $counts = Invoke-Psql @("-At", "-f", "/in/counts.sql")
  $sig    = Invoke-Psql @("-At", "-f", "/in/compare-structure.sql")
  $diffC = Compare-Object (Get-Content (Join-Path $Dir "expected_counts.txt")) @($counts | Where-Object { $_ })
  $diffS = Compare-Object (Get-Content (Join-Path $Dir "expected_signature.txt")) @($sig | Where-Object { $_ })
  $okCounts = ($null -eq $diffC); $okSig = ($null -eq $diffS)
  Write-Host ("จำนวนแถวตรงกับต้นทาง: " + $okCounts) -ForegroundColor ($(if ($okCounts) { "Green" } else { "Red" }))
  Write-Host ("โครงสร้างตรงกับต้นทาง: " + $okSig) -ForegroundColor ($(if ($okSig) { "Green" } else { "Red" }))
  if (-not $okCounts) { $diffC | Format-Table -AutoSize | Out-String | Write-Host }
  if (-not $okSig) { $diffS | Format-Table -AutoSize | Out-String | Write-Host }
  if (-not ($okCounts -and $okSig)) { Write-Host "มีส่วนที่ไม่ตรง - ส่งผลที่เห็นนี้ให้ผมตรวจ" -ForegroundColor Yellow }
}
finally {
  Remove-Item Env:\PGOPTIONS, Env:\PGPASSWORD, Env:\PGUSER, Env:\PGHOST, Env:\PGPORT, Env:\PGDATABASE -ErrorAction SilentlyContinue
}
