-- ปิด policy ที่เปิดกว้างเกินไป: "ทุกคนที่ล็อกอินอ่าน/แก้ได้ทั้งหมด"
-- (พบจากการตรวจ policy ของฐานข้อมูลจริง 8 ธ.ค. 2026)
--
-- 1) employee_documents (ตาราง + ไฟล์ใน bucket employee-documents)
--    มี policy "Authenticated manage ..." แบบ ALL / true ซ้อนอยู่ ทำให้ policy ที่ตั้งไว้ละเอียด
--    (พนักงานเห็นของตัวเอง, staff เห็นทั้งหมด) ไม่มีผล เพราะ policy แบบ PERMISSIVE รวมกันด้วย OR
--    → ลบตัวที่เปิดกว้างออก เหลือ policy "ของตัวเอง" และ "staff" ที่มีอยู่แล้ว
-- 2) bucket leave-attachments (ไฟล์แนบใบลา เช่น ใบรับรองแพทย์)
--    เดิมทุกคนที่ล็อกอินอ่านไฟล์ของทุกคนได้ → อ่านได้เฉพาะ เจ้าของไฟล์ / admin / hr /
--    ผู้ที่มีสิทธิ์ดูข้อมูลการลาของพนักงานคนนั้น (ตาม role_permissions scope) / ผู้อนุมัติที่ถูกมอบหมาย
--    และอัปโหลดได้เฉพาะลงโฟลเดอร์ของตัวเอง (<auth.uid()>/...) ตามที่แอปทำอยู่แล้ว
-- 3) bucket employee-photos
--    เดิมทุกคนที่ล็อกอิน อ่าน/เขียน/ลบ รูปของทุกคนได้ → ยังอ่านได้ทุกคน (ต้องแสดงรูปทั่วระบบ)
--    แต่เขียน/ลบได้เฉพาะ admin / hr / ผู้มีสิทธิ์เพิ่ม-แก้ไขพนักงาน / เจ้าของรูป (โฟลเดอร์ = employee id ของตัวเอง)
-- 4) face_scan_devices (มี comm_password, IP), face_scan_device_users (เลขบัตร/PIN),
--    face_scan_sync_logs, face_scan_enroll_status
--    เดิมทุกคนที่ล็อกอินอ่านได้ → admin / hr / ผู้มีสิทธิ์ดูตั้งค่าเครื่องสแกนเท่านั้น
--
-- ไม่แตะ: company_settings (anon จำกัดไปแล้ว; ผู้ล็อกอินอ่านได้ตามเดิม), ตารางอ้างอิง (ตำแหน่ง กะ
-- ประเภทการลา วันหยุด role_permissions), approval_logs/approval_assignments, bucket signatures และ
-- contract-attachments (ว่างเปล่า/โมดูลปิดอยู่ — ทบทวนเมื่อเปิดใช้)

-- ---------- 1) employee_documents ----------
DROP POLICY IF EXISTS "Authenticated manage employee_documents" ON public.employee_documents;
DROP POLICY IF EXISTS "Authenticated manage employee-documents objects" ON storage.objects;

-- ---------- 2) leave-attachments ----------
CREATE OR REPLACE FUNCTION public.can_read_leave_attachment(_path text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT
    (storage.foldername(_path))[1] = auth.uid()::text
    OR public.has_role(auth.uid(), 'admin'::app_role)
    OR public.has_role(auth.uid(), 'hr'::app_role)
    OR EXISTS (
      SELECT 1 FROM public.leave_requests lr
      WHERE lr.file_url = _path
        AND (
          public.can_view_employee_data(auth.uid(), 'leave', lr.employee_id)
          OR public.is_assigned_approver('leave', lr.employee_id)
        )
    );
$function$;

DROP POLICY IF EXISTS "Authenticated can read leave attachments" ON storage.objects;
DROP POLICY IF EXISTS "Read leave attachments (owner, staff, scoped viewers)" ON storage.objects;
CREATE POLICY "Read leave attachments (owner, staff, scoped viewers)"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'leave-attachments' AND public.can_read_leave_attachment(name));

DROP POLICY IF EXISTS "Authenticated can upload leave attachments" ON storage.objects;
DROP POLICY IF EXISTS "Upload leave attachments into own folder" ON storage.objects;
CREATE POLICY "Upload leave attachments into own folder"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'leave-attachments' AND (storage.foldername(name))[1] = auth.uid()::text);

-- ---------- 3) employee-photos ----------
-- ผู้ใช้นี้แก้ไขข้อมูลพนักงานคนนี้ได้ไหม (admin/hr ได้ทุกคน; role อื่นต้องมี can_edit และอยู่ในขอบเขต scope)
-- หมายเหตุ: can_access_module() ไม่ดู scope จึงใช้ตรวจเรื่อง "แก้ข้อมูลของใคร" ไม่ได้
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

CREATE OR REPLACE FUNCTION public.can_write_employee_photo(_path text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT
    public.has_role(auth.uid(), 'admin'::app_role)
    OR public.has_role(auth.uid(), 'hr'::app_role)
    OR EXISTS (
      SELECT 1 FROM public.employees e
      WHERE e.user_id = auth.uid() AND e.id::text = (storage.foldername(_path))[1]
    )
    -- ผู้มีสิทธิ์แก้ไขพนักงาน "ตามขอบเขต" (เช่น manager แก้ได้เฉพาะแผนกตัวเอง)
    OR (
      (storage.foldername(_path))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      AND public.can_edit_employee_record(auth.uid(), ((storage.foldername(_path))[1])::uuid)
    );
$function$;

DROP POLICY IF EXISTS "Authenticated manage employee-photos objects" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated read employee-photos objects" ON storage.objects;
CREATE POLICY "Authenticated read employee-photos objects"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'employee-photos');
DROP POLICY IF EXISTS "Write employee-photos objects (staff or owner) insert" ON storage.objects;
CREATE POLICY "Write employee-photos objects (staff or owner) insert"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'employee-photos' AND public.can_write_employee_photo(name));
DROP POLICY IF EXISTS "Write employee-photos objects (staff or owner) update" ON storage.objects;
CREATE POLICY "Write employee-photos objects (staff or owner) update"
  ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'employee-photos' AND public.can_write_employee_photo(name))
  WITH CHECK (bucket_id = 'employee-photos' AND public.can_write_employee_photo(name));
DROP POLICY IF EXISTS "Write employee-photos objects (staff or owner) delete" ON storage.objects;
CREATE POLICY "Write employee-photos objects (staff or owner) delete"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'employee-photos' AND public.can_write_employee_photo(name));

-- ---------- 4) face scan ----------
DROP POLICY IF EXISTS "Authenticated can read face_scan_devices" ON public.face_scan_devices;
DROP POLICY IF EXISTS "Staff can read face_scan_devices" ON public.face_scan_devices;
CREATE POLICY "Staff can read face_scan_devices" ON public.face_scan_devices FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role) OR public.has_role(auth.uid(), 'hr'::app_role)
         OR public.can_access_module(auth.uid(), 'settings_facescan', 'view'));

DROP POLICY IF EXISTS "Authenticated read device users" ON public.face_scan_device_users;
DROP POLICY IF EXISTS "Staff can read face_scan_device_users" ON public.face_scan_device_users;
CREATE POLICY "Staff can read face_scan_device_users" ON public.face_scan_device_users FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role) OR public.has_role(auth.uid(), 'hr'::app_role)
         OR public.can_access_module(auth.uid(), 'settings_facescan', 'view'));

DROP POLICY IF EXISTS "Authenticated can read face_scan_sync_logs" ON public.face_scan_sync_logs;
DROP POLICY IF EXISTS "Staff can read face_scan_sync_logs" ON public.face_scan_sync_logs;
CREATE POLICY "Staff can read face_scan_sync_logs" ON public.face_scan_sync_logs FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role) OR public.has_role(auth.uid(), 'hr'::app_role)
         OR public.can_access_module(auth.uid(), 'settings_facescan', 'view'));

DROP POLICY IF EXISTS "Authenticated read enroll_status" ON public.face_scan_enroll_status;
DROP POLICY IF EXISTS "Staff can read face_scan_enroll_status" ON public.face_scan_enroll_status;
CREATE POLICY "Staff can read face_scan_enroll_status" ON public.face_scan_enroll_status FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role) OR public.has_role(auth.uid(), 'hr'::app_role)
         OR public.can_access_module(auth.uid(), 'settings_facescan', 'view'));
