-- จำกัดสิทธิ์อ่าน company_settings ของผู้ที่ยังไม่ล็อกอิน (role anon)
--
-- เดิม policy "Allow anon read company_settings" เปิดให้ anon อ่านได้ "ทุกแถว" (USING true)
-- ทำให้ใครก็ตามที่มี URL + anon key (ซึ่งฝังอยู่ในหน้าเว็บ) ดึงค่าตั้งค่าบริษัทได้ทั้งหมด
-- เช่น payroll_config (อัตรา OT/ประกันสังคม/หักเงิน), office_locations (พิกัด GPS ที่ทำงาน+รัศมี),
-- company_info, approval_config
--
-- หน้า Login ต้องการเฉพาะ branding (โลโก้/ชื่อโปรแกรม) และ display_settings (ธีม) เท่านั้น
-- ผู้ที่ล็อกอินแล้ว (authenticated) ยังอ่านได้ทุก key ตาม policy เดิม
-- "Authenticated can read company_settings" และ policy สำหรับจัดการข้อมูลเดิมไม่เปลี่ยน
--
-- ลำดับที่ปลอดภัย: deploy โค้ดฝั่งเว็บ (แก้ cache ของ companySettings.ts) ก่อน แล้วค่อยรันไฟล์นี้

DROP POLICY IF EXISTS "Allow anon read company_settings" ON public.company_settings;

CREATE POLICY "Anon can read public company_settings keys"
  ON public.company_settings
  FOR SELECT
  TO anon
  USING (key IN ('branding', 'display_settings'));
