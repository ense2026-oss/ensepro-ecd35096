-- ขั้นที่ 2/2: ถอนสิทธิ์อ่านคอลัมน์อ่อนไหวของ employees จากผู้ใช้ทั่วไป
-- **รันหลังจาก** deploy แอปรุ่นที่อ่านข้อมูลผ่าน view employee_private แล้วเท่านั้น
-- (แอปรุ่นเก่าที่ยังเปิดค้างอยู่ในเบราว์เซอร์จะโหลดรายชื่อพนักงานไม่ได้จนกว่าจะรีเฟรช)
--
-- - ถอนสิทธิ์ทั้งหมดของ anon บนตารางนี้ (เดิมมี grant เต็ม พึ่ง RLS อย่างเดียว)
-- - authenticated อ่านได้เฉพาะคอลัมน์ "ไดเรกทอรี" (ชื่อ แผนก ตำแหน่ง รูป เบอร์ อีเมล ฯลฯ)
--   คอลัมน์อ่อนไหวอ่านผ่าน public.employee_private เท่านั้น
-- - ตาราง employees ออกจาก Realtime publication (payload ของ Realtime ส่งทุกคอลัมน์) —
--   แอปใช้ employees_ping แทน
-- หมายเหตุ: คอลัมน์ใหม่ที่เพิ่มในอนาคตจะไม่ถูกอ่านได้จนกว่าจะ GRANT SELECT (คอลัมน์) ให้ authenticated

REVOKE ALL ON public.employees FROM anon;
REVOKE SELECT ON public.employees FROM authenticated;
GRANT SELECT (
  id, user_id, avatar, avatar_color, avatar_text_color, photo_url,
  prefix, first_name, last_name, nickname, birth_date, nationality, gender,
  phone, email, dept, position, position_id, employee_type, start_date,
  trial_end_date, contract_end_date, shift, face_scan_id, status, username, role,
  is_protected, created_at, updated_at
) ON public.employees TO authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='employees') THEN
    ALTER PUBLICATION supabase_realtime DROP TABLE public.employees;
  END IF;
END $$;
