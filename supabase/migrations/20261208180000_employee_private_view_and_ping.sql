-- ขั้นที่ 1/2 ของการซ่อนข้อมูลอ่อนไหวในตาราง employees (ยังไม่ปิดอะไร — เพิ่มของใหม่อย่างเดียว)
--
-- ปัญหา: ทุกคนที่ล็อกอินอ่านทุกคอลัมน์ของพนักงานทุกคนได้ (รหัสผ่านเริ่มต้น, เลขบัตรประชาชน, เงินเดือน ฯลฯ)
-- แนวทาง: แยกคอลัมน์อ่อนไหวไปอ่านผ่าน view `employee_private` ที่กรองตามสิทธิ์/ขอบเขตของผู้ใช้
--         (ขั้นที่ 2 = 20261208190000 จะถอนสิทธิ์อ่านคอลัมน์เหล่านี้จากตารางตรง ๆ หลังแอปรุ่นใหม่ deploy แล้ว)
--
-- 1) can_view_employee_private(): admin/hr, หรือมีสิทธิ์ดูพนักงานคนนั้นตามขอบเขต (scope) ของโมดูล
--    employee / payroll / reports / contracts (เงินเดือนใช้ในหน้าเหล่านี้)
-- 2) view employee_private: คอลัมน์อ่อนไหว 27 ตัว; initial_password เห็นเฉพาะ admin/hr
-- 3) employees_ping: ตารางแถวเดียวไว้ให้ Realtime แจ้ง "มีการเปลี่ยนแปลงพนักงาน" โดยไม่ส่งข้อมูลพนักงานผ่าน
--    Realtime (ขั้นที่ 2 จะเอาตาราง employees ออกจาก publication)

CREATE OR REPLACE FUNCTION public.can_view_employee_private(_user_id uuid, _employee_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.has_role(_user_id, 'admin'::app_role)
      OR public.has_role(_user_id, 'hr'::app_role)
      OR public.can_view_employee_data(_user_id, 'employee', _employee_id)
      OR public.can_view_employee_data(_user_id, 'payroll', _employee_id)
      OR public.can_view_employee_data(_user_id, 'reports', _employee_id)
      OR public.can_view_employee_data(_user_id, 'contracts', _employee_id);
$function$;

CREATE OR REPLACE VIEW public.employee_private AS
SELECT
  e.id,
  e.national_id, e.id_issue_date, e.id_expire_date,
  e.religion, e.blood_group, e.address, e.home_address, e.marital_status,
  e.spouse_name, e.spouse_phone, e.father_name, e.father_phone, e.mother_name, e.mother_phone,
  e.emergency_name, e.emergency_relation, e.emergency_phone,
  e.salary, e.bank_account, e.driver_license,
  e.children, e.children_after_2018, e.sons, e.daughters, e.pvd_rate, e.tax_deductions,
  CASE WHEN public.has_role(auth.uid(), 'admin'::app_role) OR public.has_role(auth.uid(), 'hr'::app_role)
       THEN e.initial_password ELSE '' END AS initial_password
FROM public.employees e
WHERE public.can_view_employee_private(auth.uid(), e.id);

REVOKE ALL ON public.employee_private FROM PUBLIC, anon;
GRANT SELECT ON public.employee_private TO authenticated;

-- Realtime ping
CREATE TABLE IF NOT EXISTS public.employees_ping (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  changed_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.employees_ping (id) VALUES (true) ON CONFLICT DO NOTHING;
ALTER TABLE public.employees_ping ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated can read employees_ping" ON public.employees_ping;
CREATE POLICY "Authenticated can read employees_ping" ON public.employees_ping FOR SELECT TO authenticated USING (true);
REVOKE ALL ON public.employees_ping FROM PUBLIC, anon;
GRANT SELECT ON public.employees_ping TO authenticated;

CREATE OR REPLACE FUNCTION public.touch_employees_ping()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  UPDATE public.employees_ping SET changed_at = now() WHERE id;
  RETURN NULL;
END;
$function$;

DROP TRIGGER IF EXISTS trg_touch_employees_ping ON public.employees;
CREATE TRIGGER trg_touch_employees_ping
  AFTER INSERT OR UPDATE OR DELETE ON public.employees
  FOR EACH STATEMENT EXECUTE FUNCTION public.touch_employees_ping();

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='employees_ping') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.employees_ping;
  END IF;
END $$;
