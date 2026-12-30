-- ผ่อนตัวกันการแก้คอลัมน์สำคัญของ employees: ผู้ที่มีสิทธิ์ "แก้ไข" โมดูลระบบเงินเดือน (payroll)
-- แก้ เงินเดือน / อัตรา PVD / ค่าลดหย่อนภาษี ได้ (เดิมแก้ได้เฉพาะ admin/hr)
--
-- สาเหตุ: trigger guard_employee_sensitive_columns (20261208170000) ปฏิเสธการแก้เงินเดือนของทุกคนที่ไม่ใช่
-- admin/hr ทำให้ Role กำหนดเอง เช่น hrandaccountant (ฝ่ายบัญชีที่ดูแลเงินเดือน) บันทึกฟอร์มพนักงานไม่ได้
--
-- ยังห้ามเหมือนเดิม (admin/hr เท่านั้น): role, user_id, username, initial_password, status, is_protected
-- เพราะเกี่ยวกับสิทธิ์/บัญชีเข้าสู่ระบบ ไม่ใช่เรื่องเงินเดือน
--
-- หมายเหตุ: ผู้แก้ยังต้องผ่าน policy "Employees update" (can_edit_employee_record) ด้วย
-- คือ Role นั้นต้องมีสิทธิ์ "แก้ไข" โมดูลข้อมูลพนักงานและขอบเขตครอบคลุมพนักงานคนนั้น

CREATE OR REPLACE FUNCTION public.guard_employee_sensitive_columns()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_payroll_editor boolean;
BEGIN
  -- ไม่มีผู้ใช้ล็อกอิน (service role / SQL editor / edge function) → ไม่จำกัด
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF public.has_role(auth.uid(), 'admin'::app_role) OR public.has_role(auth.uid(), 'hr'::app_role) THEN
    RETURN NEW;
  END IF;

  -- คอลัมน์สิทธิ์/บัญชีผู้ใช้/สถานะ: admin/hr เท่านั้น
  IF NEW.role IS DISTINCT FROM OLD.role
     OR NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.username IS DISTINCT FROM OLD.username
     OR NEW.initial_password IS DISTINCT FROM OLD.initial_password
     OR NEW.status IS DISTINCT FROM OLD.status
     OR NEW.is_protected IS DISTINCT FROM OLD.is_protected
  THEN
    RAISE EXCEPTION 'ไม่มีสิทธิ์แก้ไขข้อมูลสำคัญของพนักงาน (เงินเดือน/สิทธิ์/สถานะ/บัญชีผู้ใช้)'
      USING ERRCODE = '42501';
  END IF;

  -- คอลัมน์เงินเดือน/ภาษี/กองทุน: ต้องมีสิทธิ์ "แก้ไข" โมดูลระบบเงินเดือน
  IF NEW.salary IS DISTINCT FROM OLD.salary
     OR NEW.pvd_rate IS DISTINCT FROM OLD.pvd_rate
     OR NEW.tax_deductions IS DISTINCT FROM OLD.tax_deductions
  THEN
    v_payroll_editor := public.can_access_module(auth.uid(), 'payroll', 'edit');
    IF NOT COALESCE(v_payroll_editor, false) THEN
      RAISE EXCEPTION 'ไม่มีสิทธิ์แก้ไขข้อมูลสำคัญของพนักงาน (เงินเดือน/สิทธิ์/สถานะ/บัญชีผู้ใช้)'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;
