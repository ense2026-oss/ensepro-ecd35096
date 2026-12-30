-- ประวัติเงินเดือน: เก็บว่าแต่ละครั้งเงินเดือนเท่าไร "มีผลตั้งแต่เดือน/ปีไหน"
-- ทำให้การคำนวณเงินเดือนของแต่ละเดือนหยิบเงินเดือนที่มีผล ณ เดือนนั้นได้ถูกต้อง
-- เดือนเก่าจึงไม่เปลี่ยนเมื่อขึ้นเงินเดือนในอนาคต (ไม่แก้ย้อนหลัง)

CREATE TABLE IF NOT EXISTS public.employee_salary_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  salary numeric NOT NULL DEFAULT 0,
  effective_year int NOT NULL,
  effective_month int NOT NULL CHECK (effective_month BETWEEN 1 AND 12),
  note text NOT NULL DEFAULT '',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (employee_id, effective_year, effective_month)
);

CREATE INDEX IF NOT EXISTS idx_salary_history_emp_month
  ON public.employee_salary_history (employee_id, effective_year DESC, effective_month DESC);

-- เงินเดือนที่ "มีผล" สำหรับเดือน/ปีที่ระบุ = แถวล่าสุดที่เดือนมีผล <= เดือนที่ขอ
CREATE OR REPLACE FUNCTION public.effective_salary(_employee_id uuid, _year int, _month int)
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT h.salary
  FROM public.employee_salary_history h
  WHERE h.employee_id = _employee_id
    AND (h.effective_year * 12 + h.effective_month) <= (_year * 12 + _month)
  ORDER BY (h.effective_year * 12 + h.effective_month) DESC
  LIMIT 1
$function$;

-- RLS: อ่าน = ผู้มีสิทธิ์ดูระบบเงินเดือน / admin ; เขียน = ผู้มีสิทธิ์แก้ระบบเงินเดือน / admin / hr
ALTER TABLE public.employee_salary_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "salary_history_select" ON public.employee_salary_history;
CREATE POLICY "salary_history_select" ON public.employee_salary_history FOR SELECT TO authenticated
  USING (has_role(auth.uid(),'admin'::app_role) OR can_access_module(auth.uid(),'payroll','view'));

DROP POLICY IF EXISTS "salary_history_insert" ON public.employee_salary_history;
CREATE POLICY "salary_history_insert" ON public.employee_salary_history FOR INSERT TO authenticated
  WITH CHECK (has_role(auth.uid(),'admin'::app_role) OR has_role(auth.uid(),'hr'::app_role)
              OR can_access_module(auth.uid(),'payroll','edit'));

DROP POLICY IF EXISTS "salary_history_update" ON public.employee_salary_history;
CREATE POLICY "salary_history_update" ON public.employee_salary_history FOR UPDATE TO authenticated
  USING (has_role(auth.uid(),'admin'::app_role) OR has_role(auth.uid(),'hr'::app_role)
         OR can_access_module(auth.uid(),'payroll','edit'))
  WITH CHECK (has_role(auth.uid(),'admin'::app_role) OR has_role(auth.uid(),'hr'::app_role)
         OR can_access_module(auth.uid(),'payroll','edit'));

DROP POLICY IF EXISTS "salary_history_delete" ON public.employee_salary_history;
CREATE POLICY "salary_history_delete" ON public.employee_salary_history FOR DELETE TO authenticated
  USING (has_role(auth.uid(),'admin'::app_role) OR has_role(auth.uid(),'hr'::app_role)
         OR can_access_module(auth.uid(),'payroll','edit'));

-- จุดตั้งต้น: คัดลอกเงินเดือนปัจจุบันของพนักงานทุกคน มีผลตั้งแต่ "เดือนที่เริ่มงาน"
-- หมายเหตุ: start_date เก็บเป็นข้อความ (อาจว่างหรือรูปแบบไม่ตรง) จึงแปลงเป็นวันที่อย่างปลอดภัยก่อน
-- (ถ้าไม่มี/รูปแบบไม่ใช่ YYYY-MM-DD ใช้ ม.ค. 2020 เป็นฐาน) ; รันซ้ำได้ ไม่ซ้ำข้อมูล
INSERT INTO public.employee_salary_history (employee_id, salary, effective_year, effective_month, note)
SELECT e.id,
       COALESCE(NULLIF(regexp_replace(COALESCE(e.salary, ''), '[^0-9.]', '', 'g'), '')::numeric, 0),
       EXTRACT(YEAR  FROM d.sd)::int,
       EXTRACT(MONTH FROM d.sd)::int,
       'ข้อมูลตั้งต้น (เงินเดือนปัจจุบัน)'
FROM public.employees e
CROSS JOIN LATERAL (
  SELECT CASE WHEN e.start_date ~ '^\d{4}-\d{2}-\d{2}'
              THEN (left(e.start_date, 10))::date
              ELSE DATE '2020-01-01' END AS sd
) d
ON CONFLICT (employee_id, effective_year, effective_month) DO NOTHING;
