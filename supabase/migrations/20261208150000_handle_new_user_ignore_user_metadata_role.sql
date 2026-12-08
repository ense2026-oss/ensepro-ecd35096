-- แก้ช่องโหว่ privilege escalation ใน trigger handle_new_user
--
-- เดิมฟังก์ชันอ่าน role จาก raw_user_meta_data->>'role' ซึ่งผู้สมัคร (หรือผู้ใช้ที่ล็อกอินอยู่ ผ่าน
-- auth.updateUser) กำหนดเองได้ → ผู้ที่เรียก signUp({ options: { data: { role: 'admin' } } })
-- ตรง ๆ ที่ Auth API ได้สิทธิ์ admin ทันที (Auth เปิดสมัครเองและยืนยันอีเมลอัตโนมัติ)
--
-- ใหม่: อ่าน role จาก raw_app_meta_data->>'role' ซึ่งตั้งได้เฉพาะด้วยสิทธิ์ service role
-- (auth.admin.createUser ใน create-employee-auth / admin-import-employees) ไม่มีค่า → 'employee'
--
-- ลำดับที่ปลอดภัย: deploy edge function create-employee-auth และ admin-import-employees
-- (เวอร์ชันที่ส่ง app_metadata.role) ให้เสร็จก่อน แล้วค่อยรันไฟล์นี้
-- ถ้ารันก่อน การสร้างบัญชี hr/manager/admin ผ่านหน้าเว็บจะได้ role 'employee' แทน
-- (แก้ภายหลังได้ที่หน้าจัดการสิทธิ์ ซึ่งเรียก sync-employee-role)

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_role_text text := COALESCE(NULLIF(NEW.raw_app_meta_data->>'role', ''), 'employee');
  v_role app_role;
BEGIN
  INSERT INTO public.profiles (id, full_name, username)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', ''),
    COALESCE(
      NULLIF(NEW.raw_user_meta_data->>'username', ''),
      split_part(NEW.email, '@', 1) || '_' || substr(NEW.id::text, 1, 8)
    )
  )
  ON CONFLICT (id) DO NOTHING;

  BEGIN
    v_role := v_role_text::app_role;
  EXCEPTION WHEN others THEN
    v_role := NULL;
  END;

  INSERT INTO public.user_roles (user_id, role, role_name)
  VALUES (NEW.id, v_role, v_role_text)
  ON CONFLICT (user_id, role_name) DO NOTHING;

  RETURN NEW;
END;
$function$;
