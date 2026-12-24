-- แก้: Role แบบกำหนดเอง (เช่น hrandaccountant ที่ไม่มีค่า enum) บันทึกสลิปเงินเดือนไม่ได้
--   "new row violates row-level security policy for table payroll_periods"
--
-- สาเหตุ: นโยบาย SELECT "Read periods" ยังเช็กจากชื่อ Role แบบ enum ตายตัว
-- (admin/hr/accountant/executive/manager) ส่วน INSERT/UPDATE/DELETE ถูกเปลี่ยนไปใช้ตารางสิทธิ์แล้ว
-- เมื่อโค้ดสั่ง insert(...).select() Postgres ต้องอ่านแถวใหม่กลับด้วย — แถวร่าง (draft)
-- ไม่ผ่านนโยบาย SELECT ของ Role กำหนดเอง จึงถูกปฏิเสธทั้งคำสั่ง
--
-- แก้โดย "เพิ่ม" เงื่อนไขตามตารางสิทธิ์ (payroll / view) เข้าไป เงื่อนไขเดิมยังอยู่ครบ
-- จึงไม่ตัดสิทธิ์ใครที่เคยเห็นอยู่

DROP POLICY IF EXISTS "Read periods" ON public.payroll_periods;
CREATE POLICY "Read periods"
ON public.payroll_periods FOR SELECT TO authenticated
USING (
  status = 'published'
  OR has_role(auth.uid(), 'admin'::app_role)
  OR has_role(auth.uid(), 'hr'::app_role)
  OR has_role(auth.uid(), 'accountant'::app_role)
  OR has_role(auth.uid(), 'executive'::app_role)
  OR has_role(auth.uid(), 'manager'::app_role)
  OR can_access_module(auth.uid(), 'payroll', 'view')
);
