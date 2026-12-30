import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from "react";
import { TaxDeduction, DEFAULT_TAX_DEDUCTION } from "@/utils/taxCalculation";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { withRetry } from "@/lib/retry";
import { isStoragePath, uploadEmployeePhoto, removeEmployeePhoto, resolveEmployeePhotoUrls } from "@/lib/employeePhoto";
import { onTable } from "@/lib/realtimeBus";
import { EMPLOYEE_PUBLIC_COLUMNS, EMPLOYEE_PRIVATE_COLUMNS, fetchEmployeePrivateRows, mergePrivate } from "@/lib/employeePrivate";
import { toast } from "sonner";
import { logInfo } from "@/lib/systemLog";

/* ───────────────────── Types ───────────────────── */
export interface EducationRecord {
  id: number;
  level: string;
  institution: string;
  major: string;
  year: string;
}

export interface WorkHistoryRecord {
  id: number;
  company: string;
  position: string;
  startDate: string;
  endDate: string;
  reason: string;
}

export interface CustomPayrollItem {
  id: string;
  name: string;
  type: "income" | "deduction";
  amount: number;
  enabled: boolean;
}

export interface Employee {
  id: string;
  avatar: string;
  avatarColor: string;
  avatarTextColor: string;
  photoUrl?: string;
  prefix: string;
  firstName: string;
  lastName: string;
  nickname: string;
  birthDate: string;
  gender: string;
  nationalId: string;
  nationality: string;
  religion: string;
  bloodGroup: string;
  idIssueDate: string;
  idExpireDate: string;
  phone: string;
  email: string;
  address: string;
  dept: string;
  position: string;
  employeeType: string;
  startDate: string;
  trialEndDate: string;
  contractEndDate: string;
  shift: string;
  faceScanId: string;
  salary: string;
  bankAccount: string;
  driverLicense: string;
  isProtected?: boolean;
  userId?: string;
  positionId?: string;
  status: "active" | "leave" | "inactive";
  homeAddress: string;
  maritalStatus: string;
  spouseName: string;
  spousePhone: string;
  fatherName: string;
  fatherPhone: string;
  motherName: string;
  motherPhone: string;
  emergencyName: string;
  emergencyRelation: string;
  emergencyPhone: string;
  education: EducationRecord[];
  workHistory: WorkHistoryRecord[];
  username: string;
  role: string;
  initialPassword?: string;
  taxDeductions?: TaxDeduction;
  children?: number;
  childrenAfter2018?: number;
  sons?: number;
  daughters?: number;
  pvdRate?: number;
  customPayrollItems?: CustomPayrollItem[];
}

/* ───────────────── DB → App mapping helpers ───────────────── */
function dbToEmployee(row: any, education: any[], workHistory: any[], payrollItems: any[]): Employee {
  return {
    id: row.id,
    avatar: row.avatar || '',
    avatarColor: row.avatar_color || 'hsl(200 70% 90%)',
    avatarTextColor: row.avatar_text_color || 'hsl(200 70% 35%)',
    photoUrl: row.photo_url || undefined,
    prefix: row.prefix || '',
    firstName: row.first_name || '',
    lastName: row.last_name || '',
    nickname: row.nickname || '',
    birthDate: row.birth_date || '',
    gender: row.gender || '',
    nationalId: row.national_id || '',
    nationality: row.nationality || 'ไทย',
    religion: row.religion || '',
    bloodGroup: row.blood_group || '',
    idIssueDate: row.id_issue_date || '',
    idExpireDate: row.id_expire_date || '',
    phone: row.phone || '',
    email: row.email || '',
    address: row.address || '',
    dept: row.dept || '',
    position: row.position || '',
    employeeType: row.employee_type || '',
    startDate: row.start_date || '',
    trialEndDate: row.trial_end_date || '',
    contractEndDate: row.contract_end_date || '',
    shift: row.shift || '',
    faceScanId: row.face_scan_id || '',
    salary: row.salary || '0',
    bankAccount: row.bank_account || '',
    driverLicense: row.driver_license || '',
    isProtected: row.is_protected === true,
    userId: row.user_id || undefined,
    positionId: row.position_id || undefined,
    status: (row.status as "active" | "leave" | "inactive") || 'active',
    homeAddress: row.home_address || '',
    maritalStatus: row.marital_status || '',
    spouseName: row.spouse_name || '',
    spousePhone: row.spouse_phone || '',
    fatherName: row.father_name || '',
    fatherPhone: row.father_phone || '',
    motherName: row.mother_name || '',
    motherPhone: row.mother_phone || '',
    emergencyName: row.emergency_name || '',
    emergencyRelation: row.emergency_relation || '',
    emergencyPhone: row.emergency_phone || '',
    username: row.username || '',
    role: row.role || 'Employee',
    initialPassword: row.initial_password || '',
    children: row.children || 0,
    childrenAfter2018: row.children_after_2018 || 0,
    sons: row.sons || 0,
    daughters: row.daughters || 0,
    pvdRate: row.pvd_rate ? Number(row.pvd_rate) : 0,
    taxDeductions: row.tax_deductions && Object.keys(row.tax_deductions).length > 0
      ? { ...DEFAULT_TAX_DEDUCTION, ...row.tax_deductions }
      : undefined,
    education: education
      .filter((e: any) => e.employee_id === row.id)
      .sort((a: any, b: any) => a.sort_order - b.sort_order)
      .map((e: any, i: number) => ({
        id: i + 1,
        level: e.level,
        institution: e.institution,
        major: e.major,
        year: e.year,
      })),
    workHistory: workHistory
      .filter((w: any) => w.employee_id === row.id)
      .sort((a: any, b: any) => a.sort_order - b.sort_order)
      .map((w: any, i: number) => ({
        id: i + 1,
        company: w.company,
        position: w.position,
        startDate: w.start_date,
        endDate: w.end_date,
        reason: w.reason,
      })),
    customPayrollItems: payrollItems
      .filter((p: any) => p.employee_id === row.id)
      .map((p: any) => ({
        id: p.id,
        name: p.name,
        type: p.type as "income" | "deduction",
        amount: Number(p.amount),
        enabled: p.enabled,
      })),
  };
}

function employeeToDb(emp: Partial<Employee>) {
  const mapped: any = {};
  if (emp.avatar !== undefined) mapped.avatar = emp.avatar;
  if (emp.avatarColor !== undefined) mapped.avatar_color = emp.avatarColor;
  if (emp.avatarTextColor !== undefined) mapped.avatar_text_color = emp.avatarTextColor;
  if (emp.photoUrl !== undefined) mapped.photo_url = emp.photoUrl;
  if (emp.prefix !== undefined) mapped.prefix = emp.prefix;
  if (emp.firstName !== undefined) mapped.first_name = emp.firstName;
  if (emp.lastName !== undefined) mapped.last_name = emp.lastName;
  if (emp.nickname !== undefined) mapped.nickname = emp.nickname;
  if (emp.birthDate !== undefined) mapped.birth_date = emp.birthDate;
  if (emp.gender !== undefined) mapped.gender = emp.gender;
  if (emp.nationalId !== undefined) mapped.national_id = emp.nationalId;
  if (emp.nationality !== undefined) mapped.nationality = emp.nationality;
  if (emp.religion !== undefined) mapped.religion = emp.religion;
  if (emp.bloodGroup !== undefined) mapped.blood_group = emp.bloodGroup;
  if (emp.idIssueDate !== undefined) mapped.id_issue_date = emp.idIssueDate;
  if (emp.idExpireDate !== undefined) mapped.id_expire_date = emp.idExpireDate;
  if (emp.phone !== undefined) mapped.phone = emp.phone;
  if (emp.email !== undefined) mapped.email = emp.email;
  if (emp.address !== undefined) mapped.address = emp.address;
  if (emp.dept !== undefined) mapped.dept = emp.dept;
  if (emp.position !== undefined) mapped.position = emp.position;
  if (emp.employeeType !== undefined) mapped.employee_type = emp.employeeType;
  if (emp.startDate !== undefined) mapped.start_date = emp.startDate;
  if (emp.trialEndDate !== undefined) mapped.trial_end_date = emp.trialEndDate;
  if (emp.contractEndDate !== undefined) mapped.contract_end_date = emp.contractEndDate;
  if (emp.shift !== undefined) mapped.shift = emp.shift;
  if (emp.faceScanId !== undefined) mapped.face_scan_id = emp.faceScanId;
  if (emp.salary !== undefined) mapped.salary = emp.salary;
  if (emp.bankAccount !== undefined) mapped.bank_account = emp.bankAccount;
  if (emp.driverLicense !== undefined) mapped.driver_license = emp.driverLicense;
  if (emp.positionId !== undefined) mapped.position_id = emp.positionId || null;
  if (emp.status !== undefined) mapped.status = emp.status;
  if (emp.homeAddress !== undefined) mapped.home_address = emp.homeAddress;
  if (emp.maritalStatus !== undefined) mapped.marital_status = emp.maritalStatus;
  if (emp.spouseName !== undefined) mapped.spouse_name = emp.spouseName;
  if (emp.spousePhone !== undefined) mapped.spouse_phone = emp.spousePhone;
  if (emp.fatherName !== undefined) mapped.father_name = emp.fatherName;
  if (emp.fatherPhone !== undefined) mapped.father_phone = emp.fatherPhone;
  if (emp.motherName !== undefined) mapped.mother_name = emp.motherName;
  if (emp.motherPhone !== undefined) mapped.mother_phone = emp.motherPhone;
  if (emp.emergencyName !== undefined) mapped.emergency_name = emp.emergencyName;
  if (emp.emergencyRelation !== undefined) mapped.emergency_relation = emp.emergencyRelation;
  if (emp.emergencyPhone !== undefined) mapped.emergency_phone = emp.emergencyPhone;
  if (emp.username !== undefined) mapped.username = emp.username;
  if (emp.role !== undefined) mapped.role = emp.role;
  if (emp.children !== undefined) mapped.children = emp.children;
  if (emp.childrenAfter2018 !== undefined) mapped.children_after_2018 = emp.childrenAfter2018;
  if (emp.sons !== undefined) mapped.sons = emp.sons;
  if (emp.daughters !== undefined) mapped.daughters = emp.daughters;
  if (emp.pvdRate !== undefined) mapped.pvd_rate = emp.pvdRate;
  if (emp.taxDeductions !== undefined) mapped.tax_deductions = emp.taxDeductions;
  if (emp.initialPassword !== undefined) mapped.initial_password = emp.initialPassword;
  mapped.updated_at = new Date().toISOString();
  return mapped;
}

/* ───────────────────── Context ───────────────────── */
interface EmployeeContextType {
  employees: Employee[];
  loading: boolean;
  addEmployee: (emp: Omit<Employee, "id">) => Promise<void>;
  updateEmployee: (id: string, data: Partial<Employee>, opts?: { salaryEffective?: { year: number; month: number } }) => Promise<void>;
  deleteEmployee: (id: string) => Promise<void>;
  getEmployeeById: (id: string) => Employee | undefined;
  refetch: () => Promise<void>;
}

const EmployeeContext = createContext<EmployeeContextType | undefined>(undefined);

/** รหัสผ่านเริ่มต้นของบัญชีที่สร้างให้พนักงานใหม่ (ตรงกับที่ใช้ตอนนำเข้า/รีเซ็ตทั้งองค์กร) */
export const DEFAULT_PASSWORD = "123456";
/** อีเมลเข้าสู่ระบบ = <ชื่อผู้ใช้>@ensepro.com — หน้า Login เติมโดเมนนี้ให้เองเมื่อพิมพ์แค่ชื่อผู้ใช้ */
export const LOGIN_EMAIL_DOMAIN = "ensepro.com";

export const EmployeeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const { session } = useAuth();
  // ป้องกันการดึงข้อมูลซ้ำ: Supabase ยิง onAuthStateChange หลายครั้ง (SIGNED_IN,
  // TOKEN_REFRESHED, revalidate ตอนสลับแท็บ) → session object เปลี่ยน identity ทุกครั้ง
  // ถ้าไม่กัน จะ fetchEmployees ซ้ำ ๆ และโหลด photo_url (~1.4MB) ซ้ำจนเน็ตตัน
  const inFlightRef = useRef(false);
  const rerunRef = useRef(false);
  // id พนักงานที่ผู้ใช้ปัจจุบัน "มีสิทธิ์เห็น" ข้อมูลอ่อนไหว — ถ้าไม่มี ห้ามเขียนทับคอลัมน์เหล่านั้นด้วยค่าว่าง
  const privateIdsRef = useRef<Set<string>>(new Set());
  const hasLoadedRef = useRef(false);
  // รายการพนักงานล่าสุดสำหรับฟังก์ชันบันทึก/ลบ (กันค่าค้างจาก closure โดยไม่ต้องสร้างฟังก์ชันใหม่ทุกครั้งที่รายการเปลี่ยน)
  const employeesRef = useRef<Employee[]>([]);
  employeesRef.current = employees;

  const fetchEmployees = useCallback(async () => {
    // กันการเรียกซ้อน: ถ้ากำลังดึงอยู่แล้ว ไม่ยิงซ้ำ (เลี่ยงโหลด photo_url ซ้ำ)
    // แต่จดไว้ว่ามีคำขอใหม่เข้ามา เพื่อดึงอีกรอบหลังรอบปัจจุบันจบ (กัน realtime update หาย)
    if (inFlightRef.current) {
      rerunRef.current = true;
      return;
    }
    inFlightRef.current = true;
    try {
      // แสดงสถานะกำลังโหลดเฉพาะครั้งแรก — รอบหลัง (realtime / หลังบันทึก) โหลดเงียบ ๆ ไม่ให้หน้ากะพริบ
      if (!hasLoadedRef.current) setLoading(true);
      // ยิงทุกคำขอพร้อมกันตั้งแต่ต้น (เดิมรอรอบแรกจบก่อนถึงยิงรอบสอง → เสียเวลาเพิ่มอีกหนึ่งรอบเครือข่าย)
      // รายการหลักแสดงทันทีที่ employees + employee_private มาถึง ส่วนประวัติ/รูปมาเติมตามหลัง
      // PostgREST ไม่ throw แต่ network ล้มเหลวอาจ throw → กลืนเป็น {data:null,error} กัน unhandled rejection
      const settle = <T,>(p: PromiseLike<T>) =>
        Promise.resolve(p).catch((e) => ({ data: null, error: e } as unknown as T));
      // withRetry: a transient 504 "upstream request timeout" comes back as
      // `error`; retry with backoff instead of leaving the app with no employees.
      // อ่านเฉพาะคอลัมน์ "ไดเรกทอรี" จากตาราง employees; ข้อมูลอ่อนไหว (เลขบัตร เงินเดือน ครอบครัว ฯลฯ)
      // อ่านผ่าน view employee_private ซึ่งส่งมาเฉพาะแถวที่ผู้ใช้มีสิทธิ์เห็น
      const empP = settle(withRetry(() => supabase.from("employees").select(EMPLOYEE_PUBLIC_COLUMNS).order("created_at")));
      const privP = fetchEmployeePrivateRows().catch((e) => {
        console.error("Failed to fetch employee_private:", e);
        return [] as Awaited<ReturnType<typeof fetchEmployeePrivateRows>>;
      });
      const eduP = settle(withRetry(() => supabase.from("employee_education").select("*")));
      const whP = settle(withRetry(() => supabase.from("employee_work_history").select("*")));
      const piP = settle(withRetry(() => supabase.from("employee_custom_payroll_items").select("*")));
      const photoP = settle(withRetry(() => supabase.from("employees").select("id,photo_url")));

      const [empRes, privRows] = await Promise.all([empP, privP]);
      if (empRes.error) throw empRes.error;

      // Quick initial render with basic employee data (no education/work/payroll)
      const mergedRows = mergePrivate((empRes.data || []) as any[], privRows);
      privateIdsRef.current = new Set(privRows.map((p) => p.id));
      const quickMapped = mergedRows.map((row: any) =>
        dbToEmployee(row, [], [], [])
      );
      setEmployees(quickMapped);
      hasLoadedRef.current = true;
      setLoading(false);

      // Then wait for related data + photo_url (already in flight)
      const [eduRes, whRes, piRes, photoRes] = await Promise.all([eduP, whP, piP, photoP]);

      const eduData = eduRes.data || [];
      const whData = whRes.data || [];
      const piData = piRes.data || [];
      // photo_url อาจเป็น (ก) path ใน Storage → เซ็นเป็น signed URL (batch ครั้งเดียว)
      // หรือ (ข) base64 เก่า / http → ใช้ตรง ๆ
      const rawPhotos = (photoRes.data || []) as { id: string; photo_url: string | null }[];
      const signedMap = await resolveEmployeePhotoUrls(
        rawPhotos.map((r) => r.photo_url).filter(isStoragePath) as string[]
      );
      const photoMap = new Map<string, string | null>();
      for (const r of rawPhotos) {
        const v = r.photo_url;
        photoMap.set(r.id, !v ? null : isStoragePath(v) ? signedMap.get(v) ?? null : v);
      }

      const enrichedRows = mergedRows.map((row: any) => ({
        ...row,
        photo_url: photoMap.get(row.id) ?? null,
      }));

      const fullMapped = enrichedRows.map((row: any) =>
        dbToEmployee(row, eduData, whData, piData)
      );
      setEmployees(fullMapped);
    } catch (err) {
      console.error("Failed to fetch employees:", err);
      setLoading(false);
    } finally {
      inFlightRef.current = false;
      // มีคำขอค้างระหว่างที่กำลังดึงอยู่ → ดึงอีกรอบให้ข้อมูลล่าสุด
      if (rerunRef.current) {
        rerunRef.current = false;
        fetchEmployees();
      }
    }
  }, []);

  // ยึดตาม user id ไม่ใช่ตัว session object — session เปลี่ยน reference ทุกครั้งที่
  // token refresh / สลับแท็บ แต่ถ้าเป็น user เดิมก็ไม่ต้องดึงข้อมูลพนักงานใหม่
  const userId = session?.user?.id ?? null;
  useEffect(() => {
    if (!userId) hasLoadedRef.current = false;
    if (userId) {
      // Defer initial fetch so it doesn't block the first render
      const timer = setTimeout(() => fetchEmployees(), 50);
      return () => clearTimeout(timer);
    }
  }, [userId, fetchEmployees]);

  // ใช้ตัวหน่วงเดียวกันทั้ง realtime และการรีเฟรชหลังบันทึก/ลบ/เพิ่ม — เหตุการณ์ที่มาพร้อมกันรวมเป็นการโหลดครั้งเดียว
  const debounceRef = useRef<ReturnType<typeof setTimeout>>();
  const scheduleFetch = useCallback((delayMs = 250) => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => { void fetchEmployees(); }, delayMs);
  }, [fetchEmployees]);

  // Realtime: refetch when employees or related tables change (any device)
  useEffect(() => {
    if (!userId) return;
    const debounced = () => scheduleFetch();
    // ใช้ channel กลางร่วมกัน (realtimeBus) + ติดตามเฉพาะตาราง employees ตารางเดียว
    // (ตารางย่อยเปลี่ยนพร้อม employees อยู่แล้ว จึง trigger ผ่าน employees เอง)
    const unsub = onTable("employees_ping", debounced);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      unsub();
    };
  }, [userId, scheduleFetch]);

  const addEmployee = useCallback(async (emp: Omit<Employee, "id">) => {
    // ตรวจซ้ำก่อนเพิ่ม: ชื่อผู้ใช้/อีเมลเข้าสู่ระบบซ้ำจะทำให้สร้างบัญชีไม่ได้ ทั้งที่ข้อมูลพนักงานถูกบันทึกไปแล้ว
    const loginEmail = (emp.email || "").replace(/\s+/g, "").trim().toLowerCase();
    if (loginEmail) {
      const { data: clash } = await supabase
        .from("employees")
        .select("id")
        .eq("email", loginEmail)
        .limit(1);
      if (clash && clash.length > 0) {
        throw new Error(`อีเมลเข้าสู่ระบบ "${loginEmail}" ถูกใช้แล้ว กรุณาใช้ชื่อผู้ใช้อื่น`);
      }
    }
    const dbData = employeeToDb({ ...emp, email: loginEmail || emp.email } as Partial<Employee>);
    // อย่าเก็บ base64 ลงแถว — อัปโหลดขึ้น Storage หลัง insert (ตอนนั้นถึงจะมี id)
    const newPhotoData =
      typeof dbData.photo_url === "string" && dbData.photo_url.startsWith("data:") ? dbData.photo_url : null;
    if (newPhotoData) delete dbData.photo_url;
    const { data, error } = await supabase.from("employees").insert(dbData).select("id").single();
    if (error) { console.error("Add employee error:", error); throw error; }

    const empId = data.id;
    let uploadedPhotoPath: string | null = null;
    if (newPhotoData) {
      try {
        const path = await uploadEmployeePhoto(empId, newPhotoData);
        uploadedPhotoPath = path;
        await supabase.from("employees").update({ photo_url: path }).eq("id", empId);
      } catch (e) {
        console.warn("Upload employee photo failed, keeping inline:", e);
        // สำรอง: เก็บ base64 ไว้เหมือนเดิม จะได้ไม่เสียรูป (เผื่อ bucket ยังไม่ถูกสร้าง)
        await supabase.from("employees").update({ photo_url: newPhotoData }).eq("id", empId);
      }
    }
    logInfo("employee", `เพิ่มพนักงาน: ${emp.firstName} ${emp.lastName}`, { employeeId: empId, name: `${emp.firstName} ${emp.lastName}`, dept: emp.dept, role: emp.role });
    // ตารางลูก 3 ตารางไม่ขึ้นต่อกัน → เขียนพร้อมกัน (เดิมรอทีละตาราง)
    const eduRows = (emp.education || []).map((e, i) => ({
      employee_id: empId, level: e.level, institution: e.institution,
      major: e.major, year: e.year, sort_order: i,
    }));
    const whRows = (emp.workHistory || []).map((w, i) => ({
      employee_id: empId, company: w.company, position: w.position,
      start_date: w.startDate, end_date: w.endDate, reason: w.reason, sort_order: i,
    }));
    const piRows = (emp.customPayrollItems || []).map((p) => ({
      employee_id: empId, name: p.name, type: p.type,
      amount: p.amount, enabled: p.enabled,
    }));
    // ประวัติเงินเดือนตั้งต้นของพนักงานใหม่ (มีผลตั้งแต่เดือนที่เริ่มงาน หรือเดือนปัจจุบันถ้าไม่มี)
    const initSalary = Number(String(emp.salary || "").replace(/[^0-9.]/g, "")) || 0;
    const sd = /^\d{4}-\d{2}-\d{2}/.test(emp.startDate || "") ? new Date(emp.startDate) : new Date();
    await Promise.all([
      eduRows.length ? supabase.from("employee_education").insert(eduRows) : null,
      whRows.length ? supabase.from("employee_work_history").insert(whRows) : null,
      piRows.length ? supabase.from("employee_custom_payroll_items").insert(piRows) : null,
      (supabase as any).from("employee_salary_history").upsert({
        employee_id: empId, salary: initSalary,
        effective_year: sd.getFullYear(), effective_month: sd.getMonth() + 1,
        note: "ข้อมูลตั้งต้น (เพิ่มพนักงาน)",
      }, { onConflict: "employee_id,effective_year,effective_month" }),
    ]);

    // Create auth account for the new employee
    // ต้องสำเร็จจริง: ถ้าสร้างบัญชีไม่ได้ให้ย้อนกลับแถวพนักงานที่เพิ่งเพิ่ม แล้วแจ้งสาเหตุ
    // (เดิมกลืน error ไว้เงียบ ๆ ทำให้ขึ้นว่าสำเร็จแต่พนักงานเข้าสู่ระบบไม่ได้)
    if (loginEmail) {
      let authFailure = "";
      try {
        const fullName = `${emp.firstName} ${emp.lastName}`.trim();
        const { data: fnData, error: fnError } = await supabase.functions.invoke("create-employee-auth", {
          body: {
            email: loginEmail,
            password: emp.initialPassword || DEFAULT_PASSWORD,
            fullName,
            role: emp.role || "Employee",
            employeeId: empId,
          },
        });
        if (fnData?.error) authFailure = fnData.error;
        else if (fnError) authFailure = fnError.message || "เรียกฟังก์ชันสร้างบัญชีไม่สำเร็จ";
      } catch (authErr: any) {
        authFailure = authErr?.message || "สร้างบัญชีไม่สำเร็จ";
      }
      if (authFailure) {
        console.error("Create auth account failed:", authFailure);
        try {
          await supabase.from("employees").delete().eq("id", empId);
          await removeEmployeePhoto(uploadedPhotoPath);
        } catch (rollbackErr) {
          console.error("Rollback of new employee failed:", rollbackErr);
        }
        await fetchEmployees();
        throw new Error(
          /already|registered|exists/i.test(authFailure)
            ? `สร้างบัญชีไม่สำเร็จ: อีเมล "${loginEmail}" มีบัญชีเข้าสู่ระบบอยู่แล้ว กรุณาใช้ชื่อผู้ใช้อื่น`
            : `สร้างบัญชีเข้าสู่ระบบไม่สำเร็จ (ยังไม่ได้เพิ่มพนักงาน): ${authFailure}`,
        );
      }
    }

    // แสดงพนักงานใหม่ในรายการทันที (ไม่ต้องรอโหลดทั้งตารางใหม่) แล้วค่อยซิงก์จริงเป็นเบื้องหลัง
    const localRow = dbToEmployee(
      { ...dbData, id: empId, photo_url: newPhotoData ?? dbData.photo_url ?? null },
      eduRows, whRows, piRows,
    );
    setEmployees((prev) => (prev.some((e) => e.id === empId) ? prev : [...prev, localRow]));
    scheduleFetch(400);
  }, [fetchEmployees, scheduleFetch]);

  const updateEmployee = useCallback(async (id: string, data: Partial<Employee>, opts?: { salaryEffective?: { year: number; month: number } }) => {
    // The login email lives in Supabase Auth, not in this table. If the email is
    // changing for an employee who already has a login, sync Auth FIRST via the
    // service-role edge function; if that fails, abort the whole save so the
    // profile email and the credential can never drift apart.
    const prevEmp = employeesRef.current.find((e) => e.id === id);
    const emailUnchanged =
      data.email !== undefined && !!prevEmp && prevEmp.email.replace(/\s+/g, "").trim().toLowerCase() === data.email.replace(/\s+/g, "").trim().toLowerCase();
    if (data.email !== undefined && !emailUnchanged) {
      const newEmail = data.email.replace(/\s+/g, "").trim().toLowerCase();
      const { data: current } = await supabase
        .from("employees")
        .select("email, user_id")
        .eq("id", id)
        .maybeSingle();
      const currentEmail = (current?.email || "").toLowerCase();
      if (current?.user_id && newEmail && newEmail !== currentEmail) {
        const { data: syncData, error: syncError } = await supabase.functions.invoke("admin-update-email", {
          body: { employeeId: id, newEmail },
        });
        if (syncError || syncData?.error) {
          const detail = syncData?.error || syncError?.message || "";
          throw new Error(
            /Failed to send a request|not found|404/i.test(detail)
              ? "เปลี่ยนอีเมลไม่สำเร็จ: ระบบซิงก์อีเมลเข้าสู่ระบบ (admin-update-email) ยังไม่ถูก deploy"
              : `เปลี่ยนอีเมลเข้าสู่ระบบไม่สำเร็จ: ${detail}`,
          );
        }
      }
    }

    const dbData = employeeToDb(data);
    // ผู้ใช้ที่ไม่มีสิทธิ์เห็นข้อมูลอ่อนไหวของคนนี้ (ฟอร์มจึงได้ค่าว่าง) ต้องไม่เขียนทับคอลัมน์เหล่านั้น
    if (!privateIdsRef.current.has(id)) {
      for (const c of EMPLOYEE_PRIVATE_COLUMNS) delete dbData[c];
    }
    // initial_password ถูกซ่อนจากผู้ที่ไม่ใช่ admin/hr (ค่าว่าง) — อย่าส่ง "" ไปทับของจริง
    if (dbData.initial_password === "") delete dbData.initial_password;
    // จัดการรูปโปรไฟล์:
    //  - base64 (รูปใหม่/รูปเก่าที่ยังไม่ย้าย) → อัปโหลดขึ้น Storage เก็บเป็น path + ลบไฟล์เดิม
    //  - "" (ลบรูป) → เคลียร์ค่า + ลบไฟล์เดิม
    //  - signed URL / path เดิม (ฟอร์มไม่ได้เปลี่ยนรูป) → อย่าเขียนทับ photo_url
    if (dbData.photo_url !== undefined) {
      const v = dbData.photo_url as string;
      if (typeof v === "string" && v.startsWith("data:")) {
        try {
          const { data: cur } = await supabase.from("employees").select("photo_url").eq("id", id).maybeSingle();
          dbData.photo_url = await uploadEmployeePhoto(id, v);
          await removeEmployeePhoto(cur?.photo_url);
        } catch (e) {
          console.warn("Upload employee photo failed, keeping inline:", e);
          // คง base64 ไว้ใน dbData.photo_url เพื่อไม่ให้รูปหาย (เผื่อ bucket ยังไม่ถูกสร้าง)
        }
      } else if (v === "") {
        const { data: cur } = await supabase.from("employees").select("photo_url").eq("id", id).maybeSingle();
        await removeEmployeePhoto(cur?.photo_url);
        // คง dbData.photo_url = "" ไว้เพื่อเคลียร์
      } else {
        delete dbData.photo_url;
      }
    }
    // .select() after update lets us detect an RLS policy silently blocking the
    // write (0 rows returned, no error) instead of reporting a false success —
    // without this, a caller lacking edit rights on this row sees "saved" while
    // nothing actually changed.
    const { data: updated, error } = await supabase.from("employees").update(dbData).eq("id", id).select("id");
    if (error) { console.error("Update employee error:", error); throw error; }
    if (!updated || updated.length === 0) {
      throw new Error("ไม่มีสิทธิ์แก้ไขข้อมูลพนักงานคนนี้");
    }
    logInfo("employee", `แก้ไขข้อมูลพนักงาน: ${prevEmp?.firstName || ""} ${prevEmp?.lastName || ""}`.trim(), { employeeId: id, fields: Object.keys(data) });

    // งานที่ไม่ขึ้นต่อกัน (ซิงก์สิทธิ์ + เขียนตารางลูก 3 ตาราง) ทำพร้อมกัน — เดิมรอทีละอย่างต่อกัน
    const tasks: Promise<unknown>[] = [];

    // บันทึกประวัติเงินเดือนเมื่อเงินเดือนเปลี่ยน — มีผลตั้งแต่เดือนที่เลือกในฟอร์ม (ไม่เลือก = เดือนปัจจุบัน)
    // เดือนที่ยังไม่บันทึกสลิปจะหยิบเงินเดือนตามเดือนที่มีผลนี้ไปคำนวณ (ไม่แก้ย้อนหลังเดือนที่ล็อกไว้)
    if (data.salary !== undefined && (!prevEmp || String(prevEmp.salary ?? "") !== String(data.salary ?? ""))) {
      const now = new Date();
      const ey = opts?.salaryEffective?.year ?? now.getFullYear();
      const em = opts?.salaryEffective?.month ?? now.getMonth() + 1;
      const salaryNum = Number(String(data.salary).replace(/[^0-9.]/g, "")) || 0;
      tasks.push((async () => {
        try {
          const uid = (await supabase.auth.getUser()).data.user?.id ?? null;
          const { error: shErr } = await (supabase as any).from("employee_salary_history").upsert({
            employee_id: id, salary: salaryNum, effective_year: ey, effective_month: em,
            note: "ปรับจากฟอร์มพนักงาน", created_by: uid,
          }, { onConflict: "employee_id,effective_year,effective_month" });
          if (shErr) toast.warning("บันทึกข้อมูลแล้ว แต่บันทึกประวัติเงินเดือนไม่สำเร็จ: " + shErr.message);
        } catch (e: any) {
          console.error("salary history write failed", e);
          toast.warning("บันทึกข้อมูลแล้ว แต่บันทึกประวัติเงินเดือนไม่สำเร็จ");
        }
      })());
    }

    // Sync role to user_roles เฉพาะเมื่อสิทธิ์เปลี่ยนจริง (ฟอร์มส่ง role มาทุกครั้งที่บันทึก — เดิมเรียก edge function ทุกครั้งเสียไป ~1 วินาที)
    if (data.role !== undefined && (!prevEmp || prevEmp.role !== data.role)) {
      tasks.push((async () => {
        try {
          const { data: syncData, error: syncError } = await supabase.functions.invoke("sync-employee-role", {
            body: { action: "sync_role", employeeId: id, newRole: data.role },
          });
          if (syncError || syncData?.error) {
            toast.warning("บันทึกข้อมูลแล้ว แต่ซิงก์สิทธิ์ไม่สำเร็จ: " + (syncData?.error || syncError?.message));
          } else if (syncData?.message === "No linked auth account") {
            toast.warning("บันทึกข้อมูลแล้ว แต่พนักงานยังไม่มีบัญชีเข้าใช้งาน สิทธิ์จะมีผลเมื่อสร้างบัญชีแล้ว");
          }
        } catch (syncErr: any) {
          console.error("Role sync failed:", syncErr);
          toast.warning("บันทึกข้อมูลแล้ว แต่ซิงก์สิทธิ์ไม่สำเร็จ");
        }
      })());
    }

    // เขียนตารางลูกเฉพาะเมื่อมีการเปลี่ยนแปลงจริง (ฟอร์มส่งมาทุกครั้ง → เดิมลบแล้วใส่ใหม่ทุกครั้งแม้ไม่ได้แก้)
    const sameList = (a: unknown[] | undefined, b: unknown[] | undefined, keys: string[]) => {
      const norm = (l: unknown[] | undefined) => JSON.stringify((l || []).map((x: any) => keys.map((k) => x?.[k] ?? "")));
      return norm(a) === norm(b);
    };
    // Re-sync education if provided
    if (data.education !== undefined && !(prevEmp && sameList(data.education, prevEmp.education, ["level", "institution", "major", "year"]))) {
      const rows = data.education.map((e, i) => ({
        employee_id: id, level: e.level, institution: e.institution,
        major: e.major, year: e.year, sort_order: i,
      }));
      tasks.push((async () => {
        await supabase.from("employee_education").delete().eq("employee_id", id);
        if (rows.length) await supabase.from("employee_education").insert(rows);
      })());
    }
    // Re-sync work history if provided
    if (data.workHistory !== undefined && !(prevEmp && sameList(data.workHistory, prevEmp.workHistory, ["company", "position", "startDate", "endDate", "reason"]))) {
      const rows = data.workHistory.map((w, i) => ({
        employee_id: id, company: w.company, position: w.position,
        start_date: w.startDate, end_date: w.endDate, reason: w.reason, sort_order: i,
      }));
      tasks.push((async () => {
        await supabase.from("employee_work_history").delete().eq("employee_id", id);
        if (rows.length) await supabase.from("employee_work_history").insert(rows);
      })());
    }
    // Re-sync payroll items if provided
    if (data.customPayrollItems !== undefined && !(prevEmp && sameList(data.customPayrollItems, prevEmp.customPayrollItems, ["name", "type", "amount", "enabled"]))) {
      const rows = data.customPayrollItems.map((p) => ({
        employee_id: id, name: p.name, type: p.type,
        amount: p.amount, enabled: p.enabled,
      }));
      tasks.push((async () => {
        await supabase.from("employee_custom_payroll_items").delete().eq("employee_id", id);
        if (rows.length) await supabase.from("employee_custom_payroll_items").insert(rows);
      })());
    }
    await Promise.all(tasks);

    // อัปเดตรายการในหน้าจอทันทีด้วยค่าที่เพิ่งบันทึก แล้วค่อยซิงก์จริงเป็นเบื้องหลัง (ไม่ให้ผู้ใช้รอโหลดทั้งตารางใหม่)
    // คอลัมน์อ่อนไหวที่ผู้ใช้คนนี้ไม่มีสิทธิ์เห็น ไม่ได้ถูกบันทึก → ไม่เอามาทับในหน้าจอด้วย
    const canSeePrivate = privateIdsRef.current.has(id);
    const patch: Partial<Employee> = {};
    for (const [k, v] of Object.entries(data) as [keyof Employee, unknown][]) {
      const cols = Object.keys(employeeToDb({ [k]: v } as Partial<Employee>)).filter((c) => c !== "updated_at");
      if (!canSeePrivate && cols.some((c) => (EMPLOYEE_PRIVATE_COLUMNS as readonly string[]).includes(c))) continue;
      if (k === "initialPassword" && v === "") continue;
      (patch as any)[k] = k === "photoUrl" && v === "" ? undefined : v;
    }
    setEmployees((prev) => prev.map((e) => (e.id === id ? { ...e, ...patch } : e)));
    scheduleFetch(400);
  }, [scheduleFetch]);

  const deleteEmployee = useCallback(async (id: string) => {
    // Protect the primary admin account from deletion regardless of role
    const target = employeesRef.current.find((e) => e.id === id);
    if (target?.isProtected) {
      throw new Error("ไม่สามารถลบบัญชีที่ถูกป้องกันไว้ได้");
    }

    // Cleanup auth account before deleting employee record
    try {
      await supabase.functions.invoke("sync-employee-role", {
        body: { action: "cleanup_employee", employeeId: id },
      });
    } catch (cleanupErr) {
      console.error("Auth cleanup failed:", cleanupErr);
    }

    const { error } = await supabase.from("employees").delete().eq("id", id);
    if (error) { console.error("Delete employee error:", error); throw error; }
    logInfo("employee", `ลบพนักงาน: ${target ? `${target.firstName} ${target.lastName}` : id}`, { employeeId: id, name: target ? `${target.firstName} ${target.lastName}` : undefined });
    // เอาออกจากรายการทันที (ไม่รอโหลดทั้งตารางใหม่ — เดิมรอหลายรอบจึงเห็นชื่อค้างอยู่เป็นสิบวินาที) แล้วซิงก์จริงเป็นเบื้องหลัง
    setEmployees((prev) => prev.filter((e) => e.id !== id));
    scheduleFetch(400);
  }, [scheduleFetch]);

  const getEmployeeById = useCallback(
    (id: string) => employees.find((e) => e.id === id),
    [employees]
  );

  return (
    <EmployeeContext.Provider value={{ employees, loading, addEmployee, updateEmployee, deleteEmployee, getEmployeeById, refetch: fetchEmployees }}>
      {children}
    </EmployeeContext.Provider>
  );
};

export const useEmployees = () => {
  const ctx = useContext(EmployeeContext);
  if (!ctx) throw new Error("useEmployees must be used within EmployeeProvider");
  return ctx;
};
