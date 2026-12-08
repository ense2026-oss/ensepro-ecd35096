<#
  ติดตั้ง Edge Functions ที่แอปใช้ ไปยังโปรเจกต์ Supabase ใหม่ (ไม่แตะโปรเจกต์เก่า)
  - ไม่ต้องตั้ง secrets เพิ่ม: ทุกฟังก์ชันใช้เฉพาะ SUPABASE_URL / ANON_KEY / SERVICE_ROLE_KEY ที่ Supabase ใส่ให้อัตโนมัติ
  - ไม่ติดตั้งเครื่องมือครั้งเดียวทิ้งที่เป็นอันตราย (reset-all-passwords, admin-fix-login-emails ฯลฯ)
  - ต้องมี Supabase access token (สร้างที่ Dashboard > Account > Access Tokens, ขึ้นต้น sbp_)
  รัน:  .\deploy-functions.ps1            (ถ้าไม่ได้ตั้ง $env:SUPABASE_ACCESS_TOKEN จะมีช่องให้วาง)
#>
param(
  [string]$ProjectRef = "ykakcneaozadkzreypag",
  [string[]]$Functions = @(
    "admin-impersonate-user","admin-reset-password","admin-update-email","admin-update-username",
    "create-employee-auth","sync-employee-role",
    "facescan-adms","facescan-ingest","facescan-bridge-poll","facescan-bridge-ack","facescan-bridge-config",
    "facescan-enroll-sync","facescan-queue-command","facescan-test-connection","facescan-token-create"
  )
)
$ErrorActionPreference = "Continue"
$root = Resolve-Path (Join-Path $PSScriptRoot "..\..")
Set-Location $root

if ($ProjectRef -eq "typckluzuzpxznrlrprq") { Write-Host "ปฏิเสธ: นี่คือโปรเจกต์เก่า" -ForegroundColor Red; exit 1 }
foreach ($f in $Functions) {
  if (-not (Test-Path "supabase\functions\$f\index.ts")) { Write-Host "ไม่พบฟังก์ชัน $f" -ForegroundColor Red; exit 1 }
}
if (-not $env:SUPABASE_ACCESS_TOKEN) {
  $sec = Read-Host "วาง Supabase access token (sbp_...)" -AsSecureString
  $env:SUPABASE_ACCESS_TOKEN = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec))
}
if ($env:SUPABASE_ACCESS_TOKEN -notmatch '^sbp_[A-Za-z0-9]+$') { Write-Host "token ไม่ใช่รูปแบบ sbp_... (ตรวจว่าวางถูก ไม่มีช่องว่าง)" -ForegroundColor Red; exit 1 }

Write-Host "ติดตั้ง $($Functions.Count) ฟังก์ชันไปยัง $ProjectRef ..."
npx --yes supabase@latest functions deploy @Functions --project-ref $ProjectRef --use-api
if ($LASTEXITCODE -ne 0) { Write-Host "ติดตั้งไม่สำเร็จ (exit $LASTEXITCODE)" -ForegroundColor Red; exit $LASTEXITCODE }

Write-Host "`nรายการฟังก์ชันบนโปรเจกต์ใหม่:"
npx --yes supabase@latest functions list --project-ref $ProjectRef
Remove-Item Env:\SUPABASE_ACCESS_TOKEN -ErrorAction SilentlyContinue
