-- ป้องกันการเขียนตาราง employees (เงินเดือน / role / รหัสผ่านเริ่มต้น ฯลฯ)
-- (พบจากการตรวจฐานข้อมูลจริง 8 ธ.ค. 2026)
--
-- ปัญหาเดิม: policy INSERT/UPDATE/DELETE ใช้ can_access_module() ซึ่ง "ไม่ดู scope" และ role "employee"
-- มี add/edit/delete = true (scope=self) บนโมดูล employee → พนักงานธรรมดาแก้เงินเดือน/role ของใครก็ได้
-- หรือลบพนักงานคนอื่นได้ด้วย API ตรง ๆ
--
-- วิธีแก้:
--  1) UPDATE: ต้องผ่าน can_edit_employee_record() (admin/hr ทุกคน; role อื่นตามสิทธิ์ + scope all/department/self)
--     หรือเป็นผู้มีสิทธิ์แก้ไขการตั้งค่าเครื่องสแกนหน้า (ใช้จับคู่รหัสสแกน)
--  2) INSERT / DELETE: admin / hr / role ที่มีสิทธิ์นั้นและ scope = all เท่านั้น
--  3) trigger กัน: คนที่ไม่ใช่ admin/hr แก้คอลัมน์สำคัญไม่ได้ (เงินเดือน, role, user_id, username,
--     initial_password, สถานะ, is_protected, ภาษี/กองทุน) ต่อให้ policy อนุญาตให้แก้แถวนั้น
--     (การเรียกจาก service role / SQL editor ที่ไม่มี auth.uid() ไม่โดนจำกัด)
--
-- ยังไม่ได้แก้ในไฟล์นี้: การ "อ่าน" employees (ทุกคนที่ล็อกอินยังอ่านได้ทุกคอลัมน์ รวม initial_password,
-- national_id, salary) — ต้องปรับฝั่งแอปก่อน แล้วค่อยปิด (ดูบันทึกในแผน)

CREATE OR REPLACE FUNCTION public.can_edit_employee_record(_user_id uuid, _target_employee_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_can_edit boolean;
  v_scope text;
BEGIN
  IF public.has_role(_user_id, 'admin'::app_role) OR public.has_role(_user_id, 'hr'::app_role) THEN
    RETURN true;
  END IF;
  SELECT rp.can_edit, rp.scope INTO v_can_edit, v_scope
  FROM public.user_roles ur
  JOIN public.role_permissions rp ON rp.role_name = ur.role_name
  WHERE ur.user_id = _user_id AND rp.module = 'employee'
  ORDER BY (CASE rp.scope WHEN 'all' THEN 3 WHEN 'department' THEN 2 ELSE 1 END) DESC
  LIMIT 1;
  IF NOT COALESCE(v_can_edit, false) THEN RETURN false; END IF;
  IF v_scope = 'all' THEN RETURN true;
  ELSIF v_scope = 'self' THEN
    RETURN EXISTS (SELECT 1 FROM public.employees e WHERE e.id = _target_employee_id AND e.user_id = _user_id);
  ELSIF v_scope = 'department' THEN
    RETURN EXISTS (SELECT 1 FROM public.employees me JOIN public.employees te ON te.dept = me.dept
                   WHERE me.user_id = _user_id AND te.id = _target_employee_id);
  END IF;
  RETURN false;
END;
$function$;

-- เพิ่ม/ลบพนักงาน: ต้องเป็น admin/hr หรือ role ที่มีสิทธิ์ add/delete และ scope = all
CREATE OR REPLACE FUNCTION public.can_add_or_delete_employee(_user_id uuid, _action text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.has_role(_user_id, 'admin'::app_role)
      OR public.has_role(_user_id, 'hr'::app_role)
      OR EXISTS (
        SELECT 1 FROM public.user_roles ur
        JOIN public.role_permissions rp ON rp.role_name = ur.role_name
        WHERE ur.user_id = _user_id AND rp.module = 'employee' AND rp.scope = 'all'
          AND ((_action = 'add' AND rp.can_add) OR (_action = 'delete' AND rp.can_delete))
      );
$function$;

DROP POLICY IF EXISTS "Employees update" ON public.employees;
CREATE POLICY "Employees update" ON public.employees FOR UPDATE TO authenticated
  USING (public.can_edit_employee_record(auth.uid(), id)
         OR public.can_access_module(auth.uid(), 'settings_facescan', 'edit'))
  WITH CHECK (public.can_edit_employee_record(auth.uid(), id)
         OR public.can_access_module(auth.uid(), 'settings_facescan', 'edit'));

DROP POLICY IF EXISTS "Employees insert" ON public.employees;
CREATE POLICY "Employees insert" ON public.employees FOR INSERT TO authenticated
  WITH CHECK (public.can_add_or_delete_employee(auth.uid(), 'add'));

DROP POLICY IF EXISTS "Employees delete" ON public.employees;
CREATE POLICY "Employees delete" ON public.employees FOR DELETE TO authenticated
  USING (public.can_add_or_delete_employee(auth.uid(), 'delete'));

-- กันการแก้คอลัมน์สำคัญโดยคนที่ไม่ใช่ admin/hr
CREATE OR REPLACE FUNCTION public.guard_employee_sensitive_columns()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  -- ไม่มีผู้ใช้ล็อกอิน (service role / SQL editor / edge function) → ไม่จำกัด
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF public.has_role(auth.uid(), 'admin'::app_role) OR public.has_role(auth.uid(), 'hr'::app_role) THEN
    RETURN NEW;
  END IF;
  IF NEW.salary IS DISTINCT FROM OLD.salary
     OR NEW.role IS DISTINCT FROM OLD.role
     OR NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.username IS DISTINCT FROM OLD.username
     OR NEW.initial_password IS DISTINCT FROM OLD.initial_password
     OR NEW.status IS DISTINCT FROM OLD.status
     OR NEW.is_protected IS DISTINCT FROM OLD.is_protected
     OR NEW.pvd_rate IS DISTINCT FROM OLD.pvd_rate
     OR NEW.tax_deductions IS DISTINCT FROM OLD.tax_deductions
  THEN
    RAISE EXCEPTION 'ไม่มีสิทธิ์แก้ไขข้อมูลสำคัญของพนักงาน (เงินเดือน/สิทธิ์/สถานะ/บัญชีผู้ใช้)'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_guard_employee_sensitive_columns ON public.employees;
CREATE TRIGGER trg_guard_employee_sensitive_columns
  BEFORE UPDATE ON public.employees
  FOR EACH ROW EXECUTE FUNCTION public.guard_employee_sensitive_columns();
