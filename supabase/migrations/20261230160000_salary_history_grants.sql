-- ให้สิทธิ์ระดับตาราง (table privileges) แก่ role authenticated
-- RLS คุมว่า "แถวไหน" เข้าถึงได้ แต่ PostgREST จะเช็ค GRANT ระดับตารางก่อน
-- ถ้าไม่ได้ GRANT จะตอบ 403 (permission denied for table) ตั้งแต่ก่อนถึงชั้น RLS
-- ตารางนี้สร้างใหม่โดยไม่มี default privileges จึงต้อง GRANT ให้ชัดเจน

GRANT SELECT, INSERT, UPDATE, DELETE ON public.employee_salary_history TO authenticated;

-- ฟังก์ชันช่วยคำนวณเงินเดือนที่มีผล (SECURITY DEFINER) — เผื่อเรียกจากฝั่ง client
GRANT EXECUTE ON FUNCTION public.effective_salary(uuid, int, int) TO authenticated;
