import { supabase } from "@/integrations/supabase/client";
import { withRetry } from "@/lib/retry";

/**
 * คอลัมน์อ่อนไหวของ employees (เลขบัตร เงินเดือน ครอบครัว รหัสผ่านเริ่มต้น ฯลฯ)
 * ไม่อ่านจากตาราง employees ตรง ๆ แล้ว (ถอนสิทธิ์ระดับคอลัมน์ไว้) — อ่านผ่าน view `employee_private`
 * ซึ่งกรองตามสิทธิ์/ขอบเขตของผู้ใช้ที่ล็อกอินอยู่ (admin/hr, หรือตาม scope ของโมดูล employee/payroll/reports/contracts)
 * และ initial_password เห็นเฉพาะ admin/hr
 */
export const EMPLOYEE_PRIVATE_COLUMNS = [
  "national_id", "id_issue_date", "id_expire_date",
  "religion", "blood_group", "address", "home_address", "marital_status",
  "spouse_name", "spouse_phone", "father_name", "father_phone", "mother_name", "mother_phone",
  "emergency_name", "emergency_relation", "emergency_phone",
  "salary", "bank_account", "driver_license",
  "children", "children_after_2018", "sons", "daughters", "pvd_rate", "tax_deductions",
  "initial_password",
] as const;

/** คอลัมน์ของ employees ที่ผู้ล็อกอินทุกคนอ่านได้ (ไดเรกทอรี) */
export const EMPLOYEE_PUBLIC_COLUMNS =
  "id,avatar,avatar_color,avatar_text_color,prefix,first_name,last_name,nickname,birth_date,gender,nationality,phone,email,dept,position,employee_type,start_date,trial_end_date,contract_end_date,shift,face_scan_id,is_protected,position_id,status,username,role,user_id,created_at,updated_at";

export type EmployeePrivateRow = { id: string } & Record<string, any>;

/** ดึงข้อมูลอ่อนไหวของพนักงานที่ผู้ใช้ปัจจุบันมีสิทธิ์เห็น (แถวที่ไม่มีสิทธิ์จะไม่ถูกส่งมา) */
export async function fetchEmployeePrivateRows(columns: readonly string[] = EMPLOYEE_PRIVATE_COLUMNS): Promise<EmployeePrivateRow[]> {
  const res: { data: any; error: { message?: string } | null } = await withRetry(
    () => (supabase as any).from("employee_private").select(["id", ...columns].join(",")),
  );
  if (res.error) throw res.error;
  return (res.data || []) as EmployeePrivateRow[];
}

/** รวมข้อมูลอ่อนไหวเข้ากับรายชื่อพนักงานตาม id (แถวที่ไม่มีสิทธิ์เห็นจะคงเดิม ไม่มีคอลัมน์อ่อนไหว) */
export function mergePrivate<T extends { id: string }>(rows: T[], priv: EmployeePrivateRow[]): (T & Record<string, any>)[] {
  const map = new Map(priv.map((p) => [p.id, p]));
  return rows.map((r) => ({ ...r, ...(map.get(r.id) || {}) }));
}
