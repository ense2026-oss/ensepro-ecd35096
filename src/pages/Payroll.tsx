import { useState, useMemo, useCallback, useRef, useEffect } from "react";
import { useEmployees, Employee, CustomPayrollItem } from "@/contexts/EmployeeContext";
import { useOrg } from "@/contexts/OrgContext";
import type { Position } from "@/contexts/OrgContext";
import { supabase } from "@/integrations/supabase/client";
import {
  Banknote, Users, TrendingUp, FileText, Search, Download, Eye, X,
  Calculator, Receipt, Wallet, ShieldCheck, ChevronDown, ChevronUp, Settings2, Plus, Trash2,
  ChevronLeft, ChevronRight,
} from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import EmployeeAvatar from "@/components/ui/employee-avatar";
import {
  calculateAnnualIncome, calculateExpenseDeduction, calculateTotalDeductions,
  calculateProgressiveTax, calculateMonthlyTax, formatCurrency,
  DEFAULT_TAX_DEDUCTION, type TaxConfig, type TaxDeduction,
} from "@/utils/taxCalculation";
import { toast } from "sonner";
import StatCarousel from "@/components/ui/stat-carousel";
import ResponsiveFilters from "@/components/ui/responsive-filters";
import { exportPnd1Excel, exportPnd1Pdf, exportPayslipExcel, exportPayslipPdf, exportPayslipPdfFromSnapshot, exportAllPayslipsExcel, primePayrollExportData } from "@/utils/exportPayroll";
import { createDownloadProgressToast } from "@/utils/downloadToast";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { usePayrollPeriod, type PayslipRow, type PayslipTaxBreakdown } from "@/hooks/usePayrollPeriod";
import { usePageQuery, unwrapAll } from "@/hooks/usePageQuery";
import { fetchAllRows, fetchAllRowsFast } from "@/lib/fetchAll";
import { useAuth } from "@/contexts/AuthContext";
import { usePermissions } from "@/contexts/PermissionsContext";
import { usePayrollConfig, DEFAULT_PAYROLL_CONFIG, type PayrollConfig } from "@/utils/payrollConfig";

/* ─── Payroll config (loaded from settings; default as fallback) ─── */
const PAYROLL_CONFIG = DEFAULT_PAYROLL_CONFIG;

/* ─── Next pay date, derived from the pay-cycle setting ─── */
function getNextPayDateInfo(config: PayrollConfig, now: Date): { label: string; daysUntil: number } | null {
  if (!config.payCycleEnabled) return null;
  const payDay = config.payCycle === "25" ? 25 : config.payCycle === "custom" ? config.customPayDay : null;
  const label = config.payCycle === "end" ? "สิ้นเดือน" : `ทุกวันที่ ${payDay}`;

  const lastDayOfMonth = (y: number, m: number) => new Date(y, m + 1, 0).getDate();
  const buildDate = (y: number, m: number) => {
    if (payDay == null) return new Date(y, m + 1, 0); // end of month
    const day = Math.min(payDay, lastDayOfMonth(y, m));
    return new Date(y, m, day);
  };

  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let next = buildDate(today.getFullYear(), today.getMonth());
  if (next < today) next = buildDate(today.getFullYear(), today.getMonth() + 1);

  const daysUntil = Math.round((next.getTime() - today.getTime()) / 86_400_000);
  return { label, daysUntil };
}

/* ─── Attendance data type ─── */
interface AttendanceStats {
  workDays: number;
  otHours: number;
  lateDays: number;
  absentDays: number;
  leaveDays: number;
}

/* ─── Per-month inline overrides ─── */
export interface PayrollOverride {
  base_salary?: number | null;
  ot_pay?: number | null;
  diligence?: number | null;
  ssf?: number | null;
  tax?: number | null;
}

/* ─── Calculation helpers ─── */
function calcPayroll(emp: Employee, config: PayrollConfig, att: AttendanceStats, override?: PayrollOverride) {
  const salary = override?.base_salary != null ? Number(override.base_salary) : (Number(emp.salary) || 0);

  const hourlyRate = salary / 30 / 8;
  const computedOt = config.otEnabled ? Math.round(att.otHours * hourlyRate * config.otRateWorkday) : 0;
  const otPay = override?.ot_pay != null ? Number(override.ot_pay) : computedOt;
  // Diligence is lost when late/absent exceeds the configured thresholds
  const lostByLate = config.deductLate && att.lateDays > config.lateThreshold;
  const lostByAbsent = config.deductAbsent && att.absentDays > config.absentThreshold;
  const computedDiligence = config.diligenceEnabled && !lostByLate && !lostByAbsent ? config.diligenceAmount : 0;
  const diligence = override?.diligence != null ? Number(override.diligence) : computedDiligence;

  // Shift allowance (flat monthly)
  const shiftAllowance = config.shiftAllowanceEnabled ? Number(config.shiftAllowanceMonthly) || 0 : 0;

  const customItems = (emp.customPayrollItems || []).filter((i) => i.enabled);
  const customIncome = customItems.filter((i) => i.type === "income").reduce((s, i) => s + i.amount, 0);
  const customDeductions = customItems.filter((i) => i.type === "deduction").reduce((s, i) => s + i.amount, 0);

  const grossPay = salary + otPay + diligence + shiftAllowance + customIncome;
  const computedSsf = config.ssfEnabled ? Math.min(Math.round(salary * config.ssfRate / 100), config.ssfCeiling) : 0;
  const ssf = override?.ssf != null ? Number(override.ssf) : computedSsf;

  const deductions: TaxDeduction = emp.taxDeductions || { ...DEFAULT_TAX_DEDUCTION };
  const annualIncome = calculateAnnualIncome(salary, otPay, diligence + customIncome);
  const computedTax = calculateMonthlyTax(config.taxConfig, annualIncome, deductions);
  const monthlyTax = override?.tax != null ? Number(override.tax) : computedTax;

  const totalDeduct = ssf + monthlyTax + customDeductions;
  const netPay = grossPay - totalDeduct;

  return { salary, otPay, otHours: att.otHours, diligence, shiftAllowance, grossPay, ssf, monthlyTax, totalDeduct, netPay, att, annualIncome, deductions, customIncome, customDeductions, customItems };
}

/** แถวสลิป (snapshot) ที่จะบันทึกลงตาราง payslips — ใช้ทั้งตอนคำนวณและตอนเผยแพร่ */
function buildSnapshotRow(
  periodId: string,
  emp: Employee,
  config: PayrollConfig,
  att: AttendanceStats,
  override?: PayrollOverride,
) {
  const p = calcPayroll(emp, config, att, override);
  const expenseDeduction = calculateExpenseDeduction(p.annualIncome);
  const totalDeductions = calculateTotalDeductions(p.deductions);
  const netIncome = Math.max(0, p.annualIncome - expenseDeduction - totalDeductions);
  const annualTax = calculateProgressiveTax(netIncome);
  return {
    period_id: periodId,
    employee_id: emp.id,
    base_salary: p.salary,
    ot_pay: p.otPay,
    ot_hours: p.otHours,
    diligence: p.diligence,
    custom_income: p.customIncome,
    custom_deduction: p.customDeductions,
    gross_pay: p.grossPay,
    ssf: p.ssf,
    tax: p.monthlyTax,
    total_deduct: p.totalDeduct,
    net_pay: p.netPay,
    attendance: att as any,
    custom_items: p.customItems as any,
    tax_breakdown: { annualIncome: p.annualIncome, expenseDeduction, totalDeductions, netIncome, annualTax } as any,
  };
}

/* ─── Inline Editable Cell ─── */
function EditableCell({
  value, onChange, className = "", readOnly = false,
}: {
  value: number; onChange: (v: number) => void; className?: string; readOnly?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(String(value));
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) {
      setDraft(String(value));
      setTimeout(() => inputRef.current?.select(), 0);
    }
  }, [editing, value]);

  const commit = () => {
    setEditing(false);
    const n = Number(draft);
    if (!isNaN(n) && n !== value) onChange(n);
  };

  if (readOnly) {
    return <span className={`tabular-nums px-1 py-0.5 ${className}`}>{formatCurrency(value)}</span>;
  }

  if (editing) {
    return (
      <input
        ref={inputRef}
        type="number"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === "Enter") commit(); if (e.key === "Escape") setEditing(false); }}
        className={`w-20 text-right text-sm tabular-nums border rounded px-1.5 py-0.5 bg-background outline-none focus:ring-1 focus:ring-primary ${className}`}
      />
    );
  }

  return (
    <span
      onClick={() => setEditing(true)}
      className={`cursor-pointer hover:bg-primary/10 rounded px-1 py-0.5 transition-colors tabular-nums ${className}`}
      title="คลิกเพื่อแก้ไข"
    >
      {formatCurrency(value)}
    </span>
  );
}

/* ─── Summary Card ─── */
function SummaryCard({ icon: Icon, label, value, color, bg }: { icon: React.ElementType; label: string; value: string; color: string; bg: string }) {
  return (
    <div className="card-base p-4" style={{ borderLeft: `4px solid ${color}` }}>
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs text-muted-foreground font-medium">{label}</p>
          <p className="text-xl font-bold font-display mt-1" style={{ color }}>{value}</p>
        </div>
        <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: bg }}>
          <Icon className="w-5 h-5" style={{ color }} />
        </div>
      </div>
    </div>
  );
}

/* ─── Custom Items Dialog ─── */
function CustomItemsDialog({
  open, onClose, emp, onSave,
}: {
  open: boolean; onClose: () => void; emp: Employee;
  onSave: (items: CustomPayrollItem[]) => void;
}) {
  const [items, setItems] = useState<CustomPayrollItem[]>(emp.customPayrollItems || []);
  const { config } = usePayrollConfig();

  useEffect(() => {
    if (open) setItems(emp.customPayrollItems || []);
  }, [open, emp]);

  const addItem = (type: "income" | "deduction") => {
    setItems([...items, { id: crypto.randomUUID(), name: "", type, amount: 0, enabled: true }]);
  };

  const addItemFromTemplate = (type: "income" | "deduction", templateId: string) => {
    const t = config.templates.find((tpl) => tpl.id === templateId);
    if (!t) return;
    setItems([...items, { id: crypto.randomUUID(), name: t.name, type, amount: t.defaultAmount, enabled: true }]);
  };

  const updateItem = (id: string, field: keyof CustomPayrollItem, value: any) => {
    setItems(items.map((i) => (i.id === id ? { ...i, [field]: value } : i)));
  };

  const removeItem = (id: string) => {
    setItems(items.filter((i) => i.id !== id));
  };

  const handleSave = () => {
    const valid = items.filter((i) => i.name.trim() !== "");
    onSave(valid);
    onClose();
    toast.success(`บันทึกรายการเพิ่มเติมของ ${emp.firstName} สำเร็จ`);
  };

  const incomeItems = items.filter((i) => i.type === "income");
  const deductionItems = items.filter((i) => i.type === "deduction");

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 pb-[10px]">
            <Settings2 className="w-5 h-5" style={{ color: "hsl(var(--primary))" }} />
            แก้ไขรายการ - {emp.firstName} {emp.lastName}
          </DialogTitle>
          <DialogDescription className="sr-only">แก้ไขรายการเงินเดือน</DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          {/* Income items */}
          <div>
            <p className="font-semibold text-sm flex items-center gap-1.5 mb-3">
              <TrendingUp className="w-4 h-4 text-emerald-500" /> รายรับเพิ่มเติม
            </p>
            <div className="space-y-2">
              {incomeItems.map((item) => (
                <div key={item.id} className="flex items-center gap-2 p-2 rounded-lg border">
                  <Switch checked={item.enabled} onCheckedChange={(v) => updateItem(item.id, "enabled", v)} />
                  <Input placeholder="ชื่อรายการ" value={item.name} onChange={(e) => updateItem(item.id, "name", e.target.value)} className="flex-1 h-8 text-sm" />
                  <Input type="number" placeholder="จำนวนเงิน" value={item.amount || ""} onChange={(e) => updateItem(item.id, "amount", Number(e.target.value))} className="w-24 h-8 text-sm text-right" />
                  <button onClick={() => removeItem(item.id)} className="p-1 rounded hover:bg-destructive/10 transition-colors"><Trash2 className="w-4 h-4 text-destructive" /></button>
                </div>
              ))}
              {incomeItems.length === 0 && <p className="text-xs text-muted-foreground py-2">ยังไม่มีรายรับเพิ่มเติม</p>}
            </div>
            <div className="flex items-center gap-2 mt-2">
              <Button variant="outline" size="sm" className="text-xs" onClick={() => addItem("income")}>
                <Plus className="w-3 h-3 mr-1" /> เพิ่มรายรับ
              </Button>
              {config.templates.some((t) => t.type === "income") && (
                <Select onValueChange={(id) => addItemFromTemplate("income", id)}>
                  <SelectTrigger className="h-8 w-44 text-xs">
                    <SelectValue placeholder="เลือกจาก Template" />
                  </SelectTrigger>
                  <SelectContent>
                    {config.templates.filter((t) => t.type === "income").map((t) => (
                      <SelectItem key={t.id} value={t.id}>{t.name || "(ไม่มีชื่อ)"}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
          </div>

          {/* Deduction items */}
          <div>
            <p className="font-semibold text-sm flex items-center gap-1.5 mb-3">
              <Wallet className="w-4 h-4 text-red-500" /> รายการหักเพิ่มเติม
            </p>
            <div className="space-y-2">
              {deductionItems.map((item) => (
                <div key={item.id} className="flex items-center gap-2 p-2 rounded-lg border">
                  <Switch checked={item.enabled} onCheckedChange={(v) => updateItem(item.id, "enabled", v)} />
                  <Input placeholder="ชื่อรายการ" value={item.name} onChange={(e) => updateItem(item.id, "name", e.target.value)} className="flex-1 h-8 text-sm" />
                  <Input type="number" placeholder="จำนวนเงิน" value={item.amount || ""} onChange={(e) => updateItem(item.id, "amount", Number(e.target.value))} className="w-24 h-8 text-sm text-right" />
                  <button onClick={() => removeItem(item.id)} className="p-1 rounded hover:bg-destructive/10 transition-colors"><Trash2 className="w-4 h-4 text-destructive" /></button>
                </div>
              ))}
              {deductionItems.length === 0 && <p className="text-xs text-muted-foreground py-2">ยังไม่มีรายการหักเพิ่มเติม</p>}
            </div>
            <div className="flex items-center gap-2 mt-2">
              <Button variant="outline" size="sm" className="text-xs" onClick={() => addItem("deduction")}>
                <Plus className="w-3 h-3 mr-1" /> เพิ่มรายการหัก
              </Button>
              {config.templates.some((t) => t.type === "deduction") && (
                <Select onValueChange={(id) => addItemFromTemplate("deduction", id)}>
                  <SelectTrigger className="h-8 w-44 text-xs">
                    <SelectValue placeholder="เลือกจาก Template" />
                  </SelectTrigger>
                  <SelectContent>
                    {config.templates.filter((t) => t.type === "deduction").map((t) => (
                      <SelectItem key={t.id} value={t.id}>{t.name || "(ไม่มีชื่อ)"}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
          </div>

          <Button onClick={handleSave} className="w-full">บันทึก</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ─── Payslip Dialog ─── */
// ตัวเลขที่ส่งให้ dialog = ตัวเลขชุดเดียวกับที่แสดงในแถวของตาราง (payrollData)
// ถ้ารอบนี้มีสลิปที่บันทึกไว้ (snapshot) จะมี taxBreakdown ติดมาด้วย → ใช้ค่าที่บันทึกไว้แทนการคำนวณใหม่
type PayslipView = ReturnType<typeof calcPayroll> & { taxBreakdown?: PayslipTaxBreakdown };

function PayslipDialog({ open, onClose, emp, payroll, config }: { open: boolean; onClose: () => void; emp: Employee; payroll: PayslipView; config: PayrollConfig }) {
  const taxConfig = config.taxConfig;
  const tb = payroll.taxBreakdown;
  const expenseDeduction = tb ? Number(tb.expenseDeduction) || 0 : calculateExpenseDeduction(payroll.annualIncome);
  const totalDeductions = tb ? Number(tb.totalDeductions) || 0 : calculateTotalDeductions(payroll.deductions);
  const netIncome = tb ? Number(tb.netIncome) || 0 : Math.max(0, payroll.annualIncome - expenseDeduction - totalDeductions);
  const annualTax = tb ? Number(tb.annualTax) || 0 : calculateProgressiveTax(netIncome);

  const customIncomeItems = payroll.customItems.filter((i) => i.type === "income");
  const customDeductionItems = payroll.customItems.filter((i) => i.type === "deduction");

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 pb-[10px]">
            <Receipt className="w-5 h-5" style={{ color: "hsl(var(--primary))" }} />
            สลิปเงินเดือน - {emp.firstName} {emp.lastName}
          </DialogTitle>
          <DialogDescription className="sr-only">รายละเอียดสลิปเงินเดือน</DialogDescription>
        </DialogHeader>

        <div className="space-y-4 text-sm">
          <div className="flex items-center gap-3 p-3 rounded-xl" style={{ background: "hsl(var(--muted))" }}>
            <EmployeeAvatar photoUrl={emp.photoUrl} avatar={emp.avatar} avatarColor={emp.avatarColor} avatarTextColor={emp.avatarTextColor} firstName={emp.firstName} size="lg" />
            <div>
              <p className="font-semibold">{emp.prefix}{emp.firstName} {emp.lastName}</p>
              <p className="text-xs text-muted-foreground">{emp.position} • {emp.dept}</p>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-2 text-center">
            {[
              { label: "วันทำงาน", val: payroll.att.workDays, c: "hsl(var(--primary))" },
              { label: "OT (ชม.)", val: payroll.otHours, c: "hsl(31 100% 53%)" },
              { label: "สาย", val: payroll.att.lateDays, c: "hsl(0 84% 50%)" },
              { label: "ลา", val: payroll.att.leaveDays, c: "hsl(220 90% 50%)" },
            ].map((s) => (
              <div key={s.label} className="p-2 rounded-lg border">
                <p className="text-xs text-muted-foreground">{s.label}</p>
                <p className="font-bold text-lg" style={{ color: s.c }}>{s.val}</p>
              </div>
            ))}
          </div>

          <div>
            <p className="font-semibold text-xs uppercase tracking-wider text-muted-foreground mb-2 flex items-center gap-1.5"><TrendingUp className="w-3.5 h-3.5" /> รายได้</p>
            <div className="space-y-1.5">
              <PayslipRow label="เงินเดือน" value={formatCurrency(payroll.salary)} />
              {config.otEnabled && <PayslipRow label={`ค่าล่วงเวลา (${payroll.otHours} ชม. x${config.otRateWorkday})`} value={formatCurrency(payroll.otPay)} />}
              <PayslipRow label="เบี้ยขยัน" value={formatCurrency(payroll.diligence)} />
              {config.shiftAllowanceEnabled && payroll.shiftAllowance > 0 && <PayslipRow label="ค่ากะ" value={formatCurrency(payroll.shiftAllowance)} />}
              {customIncomeItems.map((item) => <PayslipRow key={item.id} label={item.name} value={formatCurrency(item.amount)} />)}
              <div className="border-t pt-1.5"><PayslipRow label="รวมรายได้" value={formatCurrency(payroll.grossPay)} bold /></div>
            </div>
          </div>

          <div>
            <p className="font-semibold text-xs uppercase tracking-wider text-muted-foreground mb-2 flex items-center gap-1.5"><Wallet className="w-3.5 h-3.5" /> รายการหัก</p>
            <div className="space-y-1.5">
              <PayslipRow label="ประกันสังคม" value={formatCurrency(payroll.ssf)} />
              <PayslipRow label={`ภาษีหัก ณ ที่จ่าย (${taxConfig.method === "progressive" ? "ขั้นบันได" : `Flat ${taxConfig.flatRate}%`})`} value={formatCurrency(payroll.monthlyTax)} />
              {customDeductionItems.map((item) => <PayslipRow key={item.id} label={item.name} value={formatCurrency(item.amount)} />)}
              <div className="border-t pt-1.5"><PayslipRow label="รวมหัก" value={formatCurrency(payroll.totalDeduct)} bold /></div>
            </div>
          </div>

          <div className="p-3 rounded-xl" style={{ background: "hsl(var(--primary) / 0.08)", border: "1px solid hsl(var(--primary) / 0.2)" }}>
            <div className="flex justify-between items-center">
              <span className="font-semibold" style={{ color: "hsl(var(--primary))" }}>เงินได้สุทธิ</span>
              <span className="text-xl font-bold font-display" style={{ color: "hsl(var(--primary))" }}>฿{formatCurrency(payroll.netPay)}</span>
            </div>
          </div>

          <div className="rounded-xl border p-3 space-y-1.5">
            <p className="font-semibold text-xs uppercase tracking-wider text-muted-foreground flex items-center gap-1.5"><ShieldCheck className="w-3.5 h-3.5" /> รายละเอียดภาษี (ประมาณการ)</p>
            <PayslipRow label="รายได้รวม/ปี" value={formatCurrency(payroll.annualIncome)} />
            <PayslipRow label="หักค่าใช้จ่าย (50% สูงสุด 100,000)" value={formatCurrency(expenseDeduction)} />
            <PayslipRow label="หักค่าลดหย่อน" value={formatCurrency(totalDeductions)} />
            <PayslipRow label="รายได้สุทธิ/ปี" value={formatCurrency(netIncome)} bold />
            <PayslipRow label="ภาษี/ปี" value={formatCurrency(annualTax)} />
            <PayslipRow label="ภาษี/เดือน" value={formatCurrency(payroll.monthlyTax)} bold />
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function PayslipRow({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <div className={`flex justify-between ${bold ? "font-semibold" : ""}`}>
      <span className="text-muted-foreground">{label}</span>
      <span>{value}</span>
    </div>
  );
}

/* ─── Month/Year helpers ─── */
const THAI_MONTHS = ["มกราคม","กุมภาพันธ์","มีนาคม","เมษายน","พฤษภาคม","มิถุนายน","กรกฎาคม","สิงหาคม","กันยายน","ตุลาคม","พฤศจิกายน","ธันวาคม"];

function getMonthDateRange(year: number, month: number) {
  const startDate = `${year}-${String(month).padStart(2, "0")}-01`;
  const lastDay = new Date(year, month, 0).getDate();
  const endDate = `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
  return { startDate, endDate, totalWorkingDays: lastDay };
}

/* ═══════════════════════ Main Page ═══════════════════════ */
const Payroll = () => {
  const { employees, updateEmployee } = useEmployees();
  const { role, user } = useAuth();
  const { canAction } = usePermissions();
  const roleKey = role || "employee";
  const canEdit = canAction(roleKey, "payroll", "edit");
  const canAdd = canAction(roleKey, "payroll", "add");
  const canManage = canEdit || canAdd;
  const { config: payrollConfig } = usePayrollConfig();
  const [search, setSearch] = useState("");
  const [filterDept, setFilterDept] = useState("all");
  const [filterPosition, setFilterPosition] = useState("all");
  const { affiliations } = useOrg();
  const [sortField, setSortField] = useState<"name" | "salary" | "net">("name");
  const [sortAsc, setSortAsc] = useState(true);
  // คอลัมน์พนักงาน: ค่าเริ่มต้นยุบไว้ (แสดงแค่รูป) เหมือนหน้า "จัดการกะ"
  // โดยเฉพาะมือถือจะได้เห็นแค่ 2 คอลัมน์แรก (ลำดับ + รูป) แล้วเลื่อนดูที่เหลือ
  const [empColCollapsed, setEmpColCollapsed] = useState(true);
  const [payslipOpen, setPayslipOpen] = useState(false);
  const [selectedEmp, setSelectedEmp] = useState<Employee | null>(null);
  const [customItemsOpen, setCustomItemsOpen] = useState(false);
  const [customItemsEmp, setCustomItemsEmp] = useState<Employee | null>(null);

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  // Month/Year selector
  const now = new Date();
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());

  // Real attendance data
  const [attendanceMap, setAttendanceMap] = useState<Record<string, AttendanceStats>>({});
  const [overrideMap, setOverrideMap] = useState<Record<string, PayrollOverride>>({});
  // ประวัติเงินเดือน: ต่อพนักงาน เรียงเดือนที่มีผลจากใหม่→เก่า (ym = year*12+month)
  const [salaryHistMap, setSalaryHistMap] = useState<Record<string, { ym: number; salary: number }[]>>({});

  // ไม่รวม "ผู้ดูแลระบบ" (role admin) — จัดการอยู่ที่ ตั้งค่า → ผู้ดูแลระบบ ไม่อยู่ในรอบเงินเดือน (เหมือนหน้าพนักงาน)
  const payrollEmployees = useMemo(
    () => employees.filter((e) => (e.role || "").toLowerCase() !== "admin"),
    [employees],
  );
  const activeEmployees = useMemo(() => payrollEmployees.filter((e) => e.status === "active"), [payrollEmployees]);

  // Period & snapshot are loaded first (fast: 1 period row + ~88 payslip rows).
  // Attendance/leave/OT are only needed when there is no snapshot for every
  // employee — i.e. the period hasn't been computed yet.  This skips the
  // heaviest queries (~3,000 attendance rows) entirely on the common path.
  const { period, payslips: snapshotRows, loading: periodLoading, refetch: refetchPeriod } = usePayrollPeriod(selectedYear, selectedMonth);

  const isPublished = period?.status === "published";
  const hasPeriod = !!period;

  const snapshotMap = useMemo(() => {
    const m: Record<string, PayslipRow> = {};
    snapshotRows.forEach((r) => { m[r.employee_id] = r; });
    return m;
  }, [snapshotRows]);

  const hasActiveEmployees = activeEmployees.length > 0;
  const allHaveSnapshots = !periodLoading && snapshotRows.length >= activeEmployees.length && activeEmployees.length > 0;

  const applyAttendance = useCallback((d: { attRows: any[]; leaveRows: any[]; otRows: any[] }) => {
    const map: Record<string, AttendanceStats> = {};
    activeEmployees.forEach((emp) => {
      map[emp.id] = { workDays: 0, otHours: 0, lateDays: 0, absentDays: 0, leaveDays: 0 };
    });
    d.attRows.forEach((rec: any) => {
      if (!map[rec.employee_id]) map[rec.employee_id] = { workDays: 0, otHours: 0, lateDays: 0, absentDays: 0, leaveDays: 0 };
      const stats = map[rec.employee_id];
      if (rec.status === "present" || rec.status === "late") stats.workDays++;
      else if (rec.status === "absent") stats.absentDays++;
      if (rec.late) stats.lateDays++;
      stats.otHours += Number(rec.ot_hours) || 0;
    });
    d.leaveRows.forEach((lr: any) => {
      if (!map[lr.employee_id]) return;
      map[lr.employee_id].leaveDays += Number(lr.days) || 0;
    });
    d.otRows.forEach((ot: any) => {
      if (!map[ot.employee_id]) return;
      if (map[ot.employee_id].otHours === 0) map[ot.employee_id].otHours += Number(ot.hours) || 0;
    });
    setAttendanceMap(map);
  }, [activeEmployees]);

  const attendanceLoader = useCallback(async () => {
    const { startDate, endDate } = getMonthDateRange(selectedYear, selectedMonth);
    const [attRows, leaveRows, otRows] = await Promise.all([
      // Concurrent pagination (~3× faster than sequential for 2-4 pages)
      fetchAllRowsFast((from, to) => supabase.from("attendance_records").select("employee_id, status, late, ot_hours, date")
        .gte("date", startDate).lte("date", endDate).range(from, to)),
      // Leave/OT are small per month — single request, no pagination needed
      supabase.from("leave_requests").select("employee_id, days, status, date_from, date_to")
        .or(`date_from.lte.${endDate},date_to.gte.${startDate}`)
        .in("status", ["approved"]).then(r => { if (r.error) throw new Error(r.error.message); return r.data || []; }),
      supabase.from("overtime_requests").select("employee_id, hours, status")
        .gte("date", startDate).lte("date", endDate)
        .eq("status", "approved").then(r => { if (r.error) throw new Error(r.error.message); return r.data || []; }),
    ]);
    return { attRows: attRows as any[], leaveRows: leaveRows as any[], otRows: otRows as any[] };
  }, [selectedYear, selectedMonth]);

  // Skip attendance fetch when all employees already have snapshots (common case).
  const { loading: attendanceLoading, refetch: refetchAttendance } = usePageQuery(
    ["payroll", selectedYear, selectedMonth],
    attendanceLoader,
    applyAttendance,
    { enabled: hasActiveEmployees && !allHaveSnapshots },
  );
  const loadingData = hasActiveEmployees && !allHaveSnapshots && attendanceLoading;

  // Fetch overrides for the selected month (cached per month, see above)
  const { refetch: fetchOverrides } = usePageQuery(
    ["payroll-overrides", selectedYear, selectedMonth],
    async () => {
      const res = await supabase
        .from("payroll_overrides")
        .select("*")
        .eq("year", selectedYear)
        .eq("month", selectedMonth);
      if (res.error) throw new Error(res.error.message || "โหลดข้อมูลไม่สำเร็จ");
      return { rows: (res.data || []) as any[] };
    },
    (d) => {
      const m: Record<string, PayrollOverride> = {};
      d.rows.forEach((row: any) => {
        m[row.employee_id] = {
          base_salary: row.base_salary,
          ot_pay: row.ot_pay,
          diligence: row.diligence,
          ssf: row.ssf,
          tax: row.tax,
        };
      });
      setOverrideMap(m);
    },
  );

  // โหลดประวัติเงินเดือนทั้งหมด (ตารางเล็ก) — ใช้หาเงินเดือนที่มีผลของแต่ละเดือน
  usePageQuery(
    ["salary-history"],
    async () => {
      // ตาราง employee_salary_history ยังไม่อยู่ใน types ที่ gen ไว้ → cast any เฉพาะจุดนี้
      const res = await (supabase as any)
        .from("employee_salary_history")
        .select("employee_id, salary, effective_year, effective_month");
      if (res.error) throw new Error(res.error.message || "โหลดประวัติเงินเดือนไม่สำเร็จ");
      return { rows: (res.data || []) as any[] };
    },
    (d) => {
      const m: Record<string, { ym: number; salary: number }[]> = {};
      d.rows.forEach((r: any) => {
        (m[r.employee_id] ||= []).push({ ym: Number(r.effective_year) * 12 + Number(r.effective_month), salary: Number(r.salary) || 0 });
      });
      Object.values(m).forEach((list) => list.sort((a, b) => b.ym - a.ym));
      setSalaryHistMap(m);
    },
  );

  // เงินเดือนที่ "มีผล" สำหรับเดือน/ปีที่ระบุ (null = ไม่มีประวัติ → ใช้ค่าในตาราง employees ตามเดิม)
  const effectiveSalaryFor = useCallback((empId: string, year: number, month: number): number | null => {
    const list = salaryHistMap[empId];
    if (!list || list.length === 0) return null;
    const key = year * 12 + month;
    const found = list.find((r) => r.ym <= key);
    return found ? found.salary : null;
  }, [salaryHistMap]);

  const setOverrideField = useCallback(async (
    employeeId: string,
    field: keyof PayrollOverride,
    value: number,
  ) => {
    // Optimistic update
    setOverrideMap((prev) => ({
      ...prev,
      [employeeId]: { ...(prev[employeeId] || {}), [field]: value },
    }));
    const existing = overrideMap[employeeId];
    const payload: any = {
      employee_id: employeeId,
      year: selectedYear,
      month: selectedMonth,
      ...(existing || {}),
      [field]: value,
    };
    const { error } = await supabase
      .from("payroll_overrides")
      .upsert(payload, { onConflict: "employee_id,year,month" });
    if (error) {
      console.error(error);
      toast.error("บันทึกค่าไม่สำเร็จ: " + error.message);
      fetchOverrides();
    }
  }, [overrideMap, selectedMonth, selectedYear, fetchOverrides]);


  // ตัวกรองแผนก/ตำแหน่งแบบเดียวกับหน้าพนักงาน: เลือกงาน(แผนก)ก่อน แล้วค่อยเลือกตำแหน่ง
  const depts = useMemo(() => affiliations.map((a) => a.name), [affiliations]);
  const positions = useMemo(() => {
    const flatten = (list: Position[]): string[] =>
      list.flatMap((p) => [p.name, ...(p.children ? flatten(p.children) : [])]);
    if (filterDept === "all") {
      return ["all", ...Array.from(new Set(affiliations.flatMap((a) => flatten(a.positions))))];
    }
    const aff = affiliations.find((a) => a.name === filterDept);
    return ["all", ...Array.from(new Set(aff ? flatten(aff.positions) : []))];
  }, [affiliations, filterDept]);

  const payrollData = useMemo(() => {
    return activeEmployees.map((emp) => {
      // เดือนที่ "บันทึกสลิป" ไว้แล้ว (มี snapshot ทั้งร่างและเผยแพร่) → ใช้ตัวเลขที่บันทึกไว้
      //   ล็อกเป็นหลักฐาน ไม่เปลี่ยนตามการแก้ฐานเงินเดือนในฟอร์มพนักงาน (กันการแก้ย้อนหลัง)
      //   ถ้าต้องการให้เดือนนี้ใช้เงินเดือนใหม่ ต้องกด "คำนวณและบันทึกสลิป" ซ้ำ (ทำเอง ชัดเจน)
      // เดือนที่ยังไม่บันทึกสลิป → คำนวณสดจากข้อมูลพนักงานล่าสุด (ฐานเงินเดือนปัจจุบัน)
      const snap = snapshotMap[emp.id];
      if (snap) {
        const att: AttendanceStats = snap.attendance || { workDays: 0, otHours: 0, lateDays: 0, absentDays: 0, leaveDays: 0 };
        const ov = overrideMap[emp.id];
        const salary = ov?.base_salary != null ? Number(ov.base_salary) : Number(snap.base_salary) || 0;
        const otPay = ov?.ot_pay != null ? Number(ov.ot_pay) : Number(snap.ot_pay) || 0;
        const diligence = ov?.diligence != null ? Number(ov.diligence) : Number(snap.diligence) || 0;
        const ssf = ov?.ssf != null ? Number(ov.ssf) : Number(snap.ssf) || 0;
        const monthlyTax = ov?.tax != null ? Number(ov.tax) : Number(snap.tax) || 0;
        const customIncome = Number(snap.custom_income) || 0;
        const customDeductions = Number(snap.custom_deduction) || 0;
        const grossPay = salary + otPay + diligence + customIncome;
        const totalDeduct = ssf + monthlyTax + customDeductions;
        const netPay = grossPay - totalDeduct;
        return {
          emp,
          payroll: {
            salary, otPay,
            otHours: Number(snap.ot_hours) || 0,
            diligence,
            // แถวในตารางรวมรายได้จาก เงินเดือน+OT+เบี้ยขยัน+รายการเพิ่มเติม (ไม่มีค่ากะแยก) dialog จึงต้องตรงกัน
            shiftAllowance: 0,
            grossPay, ssf, monthlyTax, totalDeduct, netPay,
            taxBreakdown: snap.tax_breakdown,
            att,
            annualIncome: snap.tax_breakdown?.annualIncome || 0,
            deductions: emp.taxDeductions || { ...DEFAULT_TAX_DEDUCTION },
            customIncome, customDeductions,
            customItems: (snap.custom_items || []).map((i) => ({ ...i, enabled: true })) as CustomPayrollItem[],
          },
          fromSnapshot: true as const,
        };
      }
      // เดือนที่ยังไม่บันทึกสลิป: ใช้เงินเดือนที่ "มีผล" ณ เดือนนั้นจากประวัติ (เดือนเก่าได้เลขเก่า)
      const att = attendanceMap[emp.id] || { workDays: 0, otHours: 0, lateDays: 0, absentDays: 0, leaveDays: 0 };
      const eff = effectiveSalaryFor(emp.id, selectedYear, selectedMonth);
      const empForCalc = eff != null ? { ...emp, salary: String(eff) } : emp;
      return { emp, payroll: calcPayroll(empForCalc, payrollConfig, att, overrideMap[emp.id]), fromSnapshot: false as const };
    });
  }, [activeEmployees, attendanceMap, snapshotMap, overrideMap, payrollConfig, effectiveSalaryFor, selectedYear, selectedMonth]);

  /* ─── Collect all unique custom item names across employees ─── */
  const dynamicColumns = useMemo(() => {
    const incomeNames = new Map<string, string>();
    const deductionNames = new Map<string, string>();
    activeEmployees.forEach((emp) => {
      (emp.customPayrollItems || []).forEach((item) => {
        if (!item.name.trim()) return;
        if (item.type === "income" && !incomeNames.has(item.name)) incomeNames.set(item.name, item.id);
        if (item.type === "deduction" && !deductionNames.has(item.name)) deductionNames.set(item.name, item.id);
      });
    });
    return {
      income: Array.from(incomeNames.keys()),
      deduction: Array.from(deductionNames.keys()),
    };
  }, [activeEmployees]);

  const filtered = useMemo(() => {
    let list = payrollData;
    if (search) {
      const q = search.toLowerCase();
      list = list.filter(({ emp }) =>
        `${emp.firstName} ${emp.lastName}`.toLowerCase().includes(q) ||
        emp.position.toLowerCase().includes(q)
      );
    }
    if (filterDept !== "all") {
      list = list.filter(({ emp }) => emp.dept === filterDept);
    }
    if (filterPosition !== "all") {
      list = list.filter(({ emp }) => emp.position === filterPosition);
    }
    list = [...list].sort((a, b) => {
      let cmp = 0;
      if (sortField === "name") cmp = `${a.emp.firstName}`.localeCompare(`${b.emp.firstName}`);
      else if (sortField === "salary") cmp = a.payroll.salary - b.payroll.salary;
      else cmp = a.payroll.netPay - b.payroll.netPay;
      return sortAsc ? cmp : -cmp;
    });
    return list;
  }, [payrollData, search, filterDept, filterPosition, sortField, sortAsc]);

  // Reset page when filters change
  useEffect(() => { setCurrentPage(1); }, [search, filterDept, filterPosition, pageSize]);

  // Pagination calculations
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paginatedData = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, currentPage, pageSize]);

  const totals = useMemo(() => {
    return payrollData.reduce(
      (acc, { payroll }) => ({
        gross: acc.gross + payroll.grossPay,
        tax: acc.tax + payroll.monthlyTax,
        ssf: acc.ssf + payroll.ssf,
        net: acc.net + payroll.netPay,
      }),
      { gross: 0, tax: 0, ssf: 0, net: 0 }
    );
  }, [payrollData]);

  const openPayslip = (emp: Employee) => { setSelectedEmp(emp); setPayslipOpen(true); };
  // แถวของพนักงานที่เลือก — ใช้ตัวเลขชุดเดียวกับที่โชว์ในตาราง (รวม snapshot + override ของเดือนนั้น)
  const selectedRow = selectedEmp ? payrollData.find((r) => r.emp.id === selectedEmp.id) : undefined;
  const openCustomItems = (emp: Employee) => { setCustomItemsEmp(emp); setCustomItemsOpen(true); };

  const handleSaveCustomItems = (items: CustomPayrollItem[]) => {
    if (customItemsEmp) updateEmployee(customItemsEmp.id, { customPayrollItems: items });
  };

  const updateCustomItemAmount = useCallback((emp: Employee, itemName: string, type: "income" | "deduction", newAmount: number) => {
    const items = [...(emp.customPayrollItems || [])];
    const idx = items.findIndex((i) => i.name === itemName && i.type === type);
    if (idx >= 0) {
      items[idx] = { ...items[idx], amount: newAmount };
    } else {
      items.push({ id: crypto.randomUUID(), name: itemName, type, amount: newAmount, enabled: true });
    }
    updateEmployee(emp.id, { customPayrollItems: items });
  }, [updateEmployee]);

  const getCustomItemAmount = (emp: Employee, itemName: string, type: "income" | "deduction"): number => {
    const item = (emp.customPayrollItems || []).find((i) => i.name === itemName && i.type === type && i.enabled);
    return item?.amount || 0;
  };

  const toggleSort = (field: typeof sortField) => {
    if (sortField === field) setSortAsc(!sortAsc);
    else { setSortField(field); setSortAsc(true); }
  };

  const SortIcon = ({ field }: { field: typeof sortField }) => {
    if (sortField !== field) return null;
    return sortAsc ? <ChevronUp className="w-3 h-3 inline ml-0.5" /> : <ChevronDown className="w-3 h-3 inline ml-0.5" />;
  };

  const totalDynColSpan = 4 + 1 + dynamicColumns.income.length + 3 + dynamicColumns.deduction.length + 1 + 1;

  const thaiYear = selectedYear + 543;

  /* ─── Period actions: calculate, publish, unpublish ─── */
  const [savingPeriod, setSavingPeriod] = useState(false);

  const computeAndSavePayslips = useCallback(async () => {
    setSavingPeriod(true);
    try {
      // Ensure period exists
      let periodId = period?.id;
      if (!periodId) {
        const { data: newPer, error } = await supabase
          .from("payroll_periods")
          .insert({ year: selectedYear, month: selectedMonth, status: "draft" })
          .select()
          .single();
        if (error) throw error;
        periodId = newPer.id;
      } else if (isPublished) {
        toast.error("รอบนี้เผยแพร่แล้ว — ต้องยกเลิกการเผยแพร่ก่อนคำนวณใหม่");
        setSavingPeriod(false);
        return;
      }

      // Ensure attendance data is loaded (may have been deferred when snapshots existed)
      let attMap = attendanceMap;
      if (Object.keys(attMap).length === 0) {
        const freshData = await attendanceLoader();
        const m: Record<string, AttendanceStats> = {};
        activeEmployees.forEach((emp) => { m[emp.id] = { workDays: 0, otHours: 0, lateDays: 0, absentDays: 0, leaveDays: 0 }; });
        freshData.attRows.forEach((rec: any) => { if (!m[rec.employee_id]) m[rec.employee_id] = { workDays: 0, otHours: 0, lateDays: 0, absentDays: 0, leaveDays: 0 }; const s = m[rec.employee_id]; if (rec.status === "present" || rec.status === "late") s.workDays++; else if (rec.status === "absent") s.absentDays++; if (rec.late) s.lateDays++; s.otHours += Number(rec.ot_hours) || 0; });
        freshData.leaveRows.forEach((lr: any) => { if (m[lr.employee_id]) m[lr.employee_id].leaveDays += Number(lr.days) || 0; });
        freshData.otRows.forEach((ot: any) => { if (m[ot.employee_id] && m[ot.employee_id].otHours === 0) m[ot.employee_id].otHours += Number(ot.hours) || 0; });
        attMap = m;
        setAttendanceMap(m);
      }

      // Compute snapshots for all active employees
      const rows = activeEmployees.map((emp) => {
        const att = attMap[emp.id] || { workDays: 0, otHours: 0, lateDays: 0, absentDays: 0, leaveDays: 0 };
        // ตรึงเงินเดือนที่ "มีผล" ณ เดือนนี้ไว้ในสลิป (snapshot)
        const eff = effectiveSalaryFor(emp.id, selectedYear, selectedMonth);
        const empForCalc = eff != null ? { ...emp, salary: String(eff) } : emp;
        return buildSnapshotRow(periodId as string, empForCalc, payrollConfig, att, overrideMap[emp.id]);
      });

      // Wipe existing snapshots for this period, then re-insert (simple recompute strategy)
      await supabase.from("payslips").delete().eq("period_id", periodId);
      const { error: insErr } = await supabase.from("payslips").insert(rows);
      if (insErr) throw insErr;

      await refetchPeriod();
      toast.success(`บันทึกสลิปเดือน ${THAI_MONTHS[selectedMonth - 1]} ${thaiYear} แล้ว (${rows.length} คน)`);
    } catch (e: any) {
      console.error(e);
      toast.error(e?.message || "บันทึกสลิปไม่สำเร็จ");
    } finally {
      setSavingPeriod(false);
    }
  }, [period?.id, isPublished, selectedYear, selectedMonth, activeEmployees, attendanceMap, overrideMap, refetchPeriod, thaiYear, payrollConfig, attendanceLoader, effectiveSalaryFor]);

  const publishPeriod = useCallback(async () => {
    if (!period) return;
    setSavingPeriod(true);
    try {
      // เผยแพร่ตัวเลขที่บันทึกไว้ตอนกด "คำนวณและบันทึกสลิป" ตามเดิม (ไม่คำนวณใหม่ขณะเผยแพร่)
      // ถ้าต้องการให้สลิปใช้เงินเดือนใหม่ ต้องกดคำนวณใหม่ก่อนเผยแพร่
      const { error } = await supabase
        .from("payroll_periods")
        .update({ status: "published", published_at: new Date().toISOString(), published_by: user?.id || null })
        .eq("id", period.id);
      if (error) throw error;

      // Notify employees with a payslip in this period
      const empIds = snapshotRows.map((r) => r.employee_id);
      if (empIds.length > 0) {
        const { data: empUsers } = await supabase
          .from("employees")
          .select("id, user_id")
          .in("id", empIds);
        const notes = (empUsers || [])
          .filter((e: any) => e.user_id)
          .map((e: any) => ({
            user_id: e.user_id,
            title: `สลิปเงินเดือนเดือน ${THAI_MONTHS[selectedMonth - 1]} ${thaiYear}`,
            description: "พร้อมให้ดาวน์โหลดแล้วในเมนู 'สลิปเงินเดือนของฉัน'",
            type: "system",
            action_label: "เปิดดู",
          }));
        if (notes.length > 0) await supabase.from("app_notifications").insert(notes);
      }

      await refetchPeriod();
      toast.success("เผยแพร่สลิปให้พนักงานเรียบร้อย");
    } catch (e: any) {
      console.error(e);
      toast.error(e?.message || "เผยแพร่ไม่สำเร็จ");
    } finally {
      setSavingPeriod(false);
    }
  }, [period, snapshotRows, selectedMonth, thaiYear, refetchPeriod, user?.id]);

  const unpublishPeriod = useCallback(async () => {
    if (!period) return;
    if (!confirm("ยกเลิกการเผยแพร่สลิปเดือนนี้?")) return;
    setSavingPeriod(true);
    try {
      const { error } = await supabase
        .from("payroll_periods")
        .update({ status: "draft", published_at: null, published_by: null })
        .eq("id", period.id);
      if (error) throw error;
      await refetchPeriod();
      toast.success("ยกเลิกการเผยแพร่แล้ว");
    } catch (e: any) {
      toast.error(e?.message || "ยกเลิกไม่สำเร็จ");
    } finally {
      setSavingPeriod(false);
    }
  }, [period, refetchPeriod]);


  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-row items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-bold font-display">ระบบเงินเดือน</h2>
          <p className="hidden sm:block text-sm text-muted-foreground mt-0.5">
            สรุปเงินเดือนประจำเดือน {THAI_MONTHS[selectedMonth - 1]} {thaiYear}
            {(() => {
              const info = getNextPayDateInfo(payrollConfig, new Date());
              if (!info) return null;
              return (
                <span className="ml-2 text-xs px-2 py-0.5 rounded-full bg-primary/10 text-primary font-medium">
                  รอบจ่าย {info.label} · อีก {info.daysUntil} วัน
                </span>
              );
            })()}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap justify-end">
          {/* Month/Year selector */}
          <select
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(Number(e.target.value))}
            className="hidden sm:block px-3 py-2 text-sm rounded-xl border bg-muted/30 outline-none cursor-pointer"
          >
            {THAI_MONTHS.map((m, i) => (
              <option key={i} value={i + 1}>{m}</option>
            ))}
          </select>
          <select
            value={selectedYear}
            onChange={(e) => setSelectedYear(Number(e.target.value))}
            className="hidden sm:block px-3 py-2 text-sm rounded-xl border bg-muted/30 outline-none cursor-pointer"
          >
            {Array.from({ length: 5 }, (_, i) => now.getFullYear() - 2 + i).map((y) => (
              <option key={y} value={y}>{y + 543}</option>
            ))}
          </select>
          <button onClick={async () => { await primePayrollExportData(selectedYear, selectedMonth); exportAllPayslipsExcel(payrollEmployees); toast.success("ส่งออกสลิปเงินเดือนทั้งหมด Excel สำเร็จ"); }} aria-label="Export Excel" title="Export Excel" className="flex items-center justify-center gap-2 h-10 w-10 sm:w-auto sm:px-3 sm:py-2 rounded-xl border text-sm font-medium hover:bg-muted transition-colors">
            <Download className="w-4 h-4" /> <span className="hidden sm:inline">Export Excel</span>
          </button>
          <button onClick={async () => { await primePayrollExportData(selectedYear, selectedMonth); await exportPnd1Pdf(payrollEmployees, THAI_MONTHS[selectedMonth - 1], String(thaiYear)); toast.success("ส่งออก ภ.ง.ด.1 PDF สำเร็จ"); }} aria-label="ภ.ง.ด.1 PDF" title="ภ.ง.ด.1 PDF" className="flex items-center justify-center gap-2 h-10 w-10 sm:w-auto sm:px-3 sm:py-2 rounded-xl border text-sm font-medium hover:bg-muted transition-colors">
            <FileText className="w-4 h-4" /> <span className="hidden sm:inline">ภ.ง.ด.1 PDF</span>
          </button>
        </div>
      </div>

      {/* Period status banner */}
      <div
        className="card-base p-4 flex flex-col md:flex-row md:items-center gap-3 justify-between"
        style={{
          borderLeft: `4px solid ${isPublished ? "hsl(142 70% 40%)" : hasPeriod ? "hsl(31 100% 53%)" : "hsl(var(--muted-foreground))"}`,
        }}
      >
        <div className="flex items-center gap-3">
          <Receipt className="w-5 h-5 text-muted-foreground" />
          <div>
            <p className="font-semibold">
              รอบเงินเดือน {THAI_MONTHS[selectedMonth - 1]} {thaiYear}
              <span
                className="ml-2 inline-block px-2 py-0.5 rounded-full text-xs font-medium"
                style={{
                  background: isPublished ? "hsl(142 70% 90%)" : hasPeriod ? "hsl(31 100% 93%)" : "hsl(var(--muted))",
                  color: isPublished ? "hsl(142 70% 30%)" : hasPeriod ? "hsl(31 100% 40%)" : "hsl(var(--muted-foreground))",
                }}
              >
                {isPublished ? "เผยแพร่แล้ว" : hasPeriod ? "ฉบับร่าง" : "ยังไม่ได้คำนวณ"}
              </span>
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">
              {isPublished
                ? `เผยแพร่เมื่อ ${period?.published_at ? new Date(period.published_at).toLocaleString("th-TH") : "-"} • พนักงานเห็นสลิปของตัวเองได้แล้ว`
                : hasPeriod
                ? `บันทึกสลิป ${snapshotRows.length} คน — ตรวจสอบและกด 'เผยแพร่' เพื่อส่งให้พนักงาน`
                : "ตัวเลขด้านล่างคำนวณจากข้อมูลล่าสุด กดปุ่มเพื่อบันทึกเป็นสลิปประจำเดือนนี้"}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {!isPublished && canManage && (
            <Button onClick={computeAndSavePayslips} disabled={savingPeriod || loadingData} size="sm">
              <Calculator className="w-4 h-4 mr-1.5" />
              {hasPeriod ? "คำนวณใหม่" : "คำนวณและบันทึกสลิปเดือนนี้"}
            </Button>
          )}
          {hasPeriod && !isPublished && canEdit && (
            <Button onClick={publishPeriod} disabled={savingPeriod || snapshotRows.length === 0} size="sm" variant="default">
              <FileText className="w-4 h-4 mr-1.5" />
              เผยแพร่ให้พนักงาน
            </Button>
          )}
          {isPublished && canEdit && (
            <Button onClick={unpublishPeriod} disabled={savingPeriod} size="sm" variant="outline">
              ยกเลิกการเผยแพร่
            </Button>
          )}
        </div>
      </div>

      {/* Summary Cards */}

      <StatCarousel>
        <SummaryCard icon={Banknote} label="รายได้รวม" value={`฿${formatCurrency(totals.gross)}`} color="hsl(var(--primary))" bg="hsl(var(--primary) / 0.1)" />
        <SummaryCard icon={Calculator} label="ภาษีหัก ณ ที่จ่าย" value={`฿${formatCurrency(totals.tax)}`} color="hsl(31 100% 53%)" bg="hsl(31 100% 93%)" />
        <SummaryCard icon={ShieldCheck} label="ประกันสังคม" value={`฿${formatCurrency(totals.ssf)}`} color="hsl(220 90% 50%)" bg="hsl(220 90% 93%)" />
        <SummaryCard icon={Wallet} label="เงินได้สุทธิรวม" value={`฿${formatCurrency(totals.net)}`} color="hsl(90 100% 30%)" bg="hsl(90 100% 92%)" />
      </StatCarousel>

      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Users className="w-4 h-4" />
        <span>พนักงานที่คำนวณเงินเดือน: <strong className="text-foreground">{activeEmployees.length}</strong> คน</span>
        {loadingData && <span className="text-xs animate-pulse ml-2">กำลังโหลดข้อมูล...</span>}
      </div>

      {/* Filters */}
      <ResponsiveFilters activeCount={(filterDept !== "all" ? 1 : 0) + (filterPosition !== "all" ? 1 : 0) + (search.trim() ? 1 : 0)}>
        <div className="relative flex-1 min-w-[160px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
          <input type="text" placeholder="ค้นหาพนักงาน..." value={search} onChange={(e) => setSearch(e.target.value)} className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border bg-muted/30 outline-none" />
        </div>
        <select value={filterDept} onChange={(e) => { setFilterDept(e.target.value); setFilterPosition("all"); }} className="flex-1 min-w-[120px] px-3 py-2 text-sm rounded-xl border bg-muted/30 outline-none cursor-pointer">
          <option value="all">ทุกแผนก</option>
          {depts.map((d) => <option key={d} value={d}>{d}</option>)}
        </select>
        <select value={filterPosition} onChange={(e) => setFilterPosition(e.target.value)} disabled={filterDept === "all"} className="flex-1 min-w-[120px] px-3 py-2 text-sm rounded-xl border bg-muted/30 outline-none cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed">
          {positions.map((p) => <option key={p} value={p}>{p === "all" ? (filterDept === "all" ? "เลือกงานก่อน" : "ทุกตำแหน่ง") : p}</option>)}
        </select>
        <select
          value={selectedMonth}
          onChange={(e) => setSelectedMonth(Number(e.target.value))}
          className="flex-1 min-w-[120px] px-3 py-2 text-sm rounded-xl border bg-muted/30 outline-none cursor-pointer"
        >
          {THAI_MONTHS.map((m, i) => (
            <option key={i} value={i + 1}>{m}</option>
          ))}
        </select>
        <select
          value={selectedYear}
          onChange={(e) => setSelectedYear(Number(e.target.value))}
          className="min-w-[100px] px-3 py-2 text-sm rounded-xl border bg-muted/30 outline-none cursor-pointer"
        >
          {Array.from({ length: 5 }, (_, i) => now.getFullYear() - 2 + i).map((y) => (
            <option key={y} value={y}>{y + 543}</option>
          ))}
        </select>
      </ResponsiveFilters>

      {/* Table */}
      <div className="card-base overflow-hidden">
        <p className="md:hidden text-[10px] text-muted-foreground px-3 pt-2 flex items-center gap-1"><ChevronLeft className="w-3 h-3" />ปัดซ้าย-ขวาเพื่อดูคอลัมน์อื่น<ChevronRight className="w-3 h-3" /></p>
        {/* มือถือ: ให้เลื่อนแนวนอนในตาราง ส่วนแนวตั้งให้หน้าเลื่อนเอง (ตารางแบ่งหน้าละ ≤ 100 แถวอยู่แล้ว) นิ้วจะได้ไม่ติดอยู่ในตาราง */}
        <div className="overflow-x-auto md:overflow-auto md:max-h-[85dvh] overscroll-x-contain">
          <table className="w-full text-sm whitespace-nowrap">
            <thead className="sticky top-0 z-20">
              <tr style={{ background: "hsl(var(--muted))" }}>
                <th className="text-right pr-2 pl-1 py-3 font-semibold sticky left-0 z-30 w-[40px] min-w-[40px]" style={{ background: "hsl(var(--muted))" }} title="ลำดับ">#</th>
                <th className={`py-3 font-semibold sticky left-[40px] z-30 ${empColCollapsed ? "px-1 w-[56px]" : "text-left pl-2 pr-4"}`} style={{ background: "hsl(var(--muted))" }}>
                  <div className={`flex items-center ${empColCollapsed ? "justify-center" : "justify-between gap-2"}`}>
                    {!empColCollapsed && <span>พนักงาน</span>}
                    <button onClick={() => setEmpColCollapsed((c) => !c)} className="p-1 rounded-lg hover:bg-muted transition-colors" title={empColCollapsed ? "ขยายคอลัมน์พนักงาน" : "ยุบคอลัมน์พนักงาน"}>
                      {empColCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
                    </button>
                  </div>
                </th>
                <th className="text-right px-3 py-3 font-semibold cursor-pointer select-none" onClick={() => toggleSort("salary")}>
                  เงินเดือน <SortIcon field="salary" />
                </th>
                <th className="text-right px-3 py-3 font-semibold">OT</th>
                <th className="text-right px-3 py-3 font-semibold">เบี้ยขยัน</th>
                {dynamicColumns.income.map((name) => (
                  <th key={`h-inc-${name}`} className="text-right px-3 py-3 font-semibold text-emerald-600">{name}</th>
                ))}
                <th className="text-right px-3 py-3 font-semibold">ประกันสังคม</th>
                <th className="text-right px-3 py-3 font-semibold">ภาษี</th>
                {dynamicColumns.deduction.map((name) => (
                  <th key={`h-ded-${name}`} className="text-right px-3 py-3 font-semibold text-red-500">{name}</th>
                ))}
                <th className="text-right px-3 py-3 font-semibold cursor-pointer select-none" onClick={() => toggleSort("net")}>
                  สุทธิ <SortIcon field="net" />
                </th>
                <th className="text-center px-3 py-3 font-semibold w-24">จัดการ</th>
              </tr>
            </thead>
            <tbody>
              {paginatedData.map(({ emp, payroll }, idx) => (
                <tr key={emp.id} className="border-t hover:bg-muted/30 transition-colors">
                  <td className="text-right pr-2 pl-1 py-3 sticky left-0 z-10 bg-background text-muted-foreground w-[40px] min-w-[40px]">{(currentPage - 1) * pageSize + idx + 1}</td>
                  <td className={`py-3 sticky left-[40px] z-10 bg-background ${empColCollapsed ? "px-1" : "pl-2 pr-4"}`}>
                    <div className={`flex items-center ${empColCollapsed ? "justify-center" : "gap-2.5"}`}>
                      <EmployeeAvatar photoUrl={emp.photoUrl} avatar={emp.avatar} avatarColor={emp.avatarColor} avatarTextColor={emp.avatarTextColor} firstName={emp.firstName} size="sm" rounded="lg" />
                      {!empColCollapsed && (
                        <div>
                          <p className="font-medium leading-tight">{emp.firstName} {emp.lastName}</p>
                          <p className="text-xs text-muted-foreground">{emp.position}</p>
                        </div>
                      )}
                    </div>
                  </td>
                  <td className="text-right px-3 py-3">
                    <EditableCell value={payroll.salary} onChange={(v) => setOverrideField(emp.id, "base_salary", v)} readOnly={!canEdit} />
                  </td>
                  <td className="text-right px-3 py-3">
                    <EditableCell value={payroll.otPay} onChange={(v) => setOverrideField(emp.id, "ot_pay", v)} readOnly={!canEdit} />
                  </td>
                  <td className="text-right px-3 py-3">
                    <EditableCell value={payroll.diligence} onChange={(v) => setOverrideField(emp.id, "diligence", v)} readOnly={!canEdit} />
                  </td>
                  {dynamicColumns.income.map((name) => (
                    <td key={`${emp.id}-inc-${name}`} className="text-right px-3 py-3">
                      <EditableCell
                        value={getCustomItemAmount(emp, name, "income")}
                        onChange={(v) => updateCustomItemAmount(emp, name, "income", v)}
                        readOnly={!canEdit}
                      />
                    </td>
                  ))}
                  <td className="text-right px-3 py-3">
                    <EditableCell value={payroll.ssf} onChange={(v) => setOverrideField(emp.id, "ssf", v)} readOnly={!canEdit} />
                  </td>
                  <td className="text-right px-3 py-3">
                    <EditableCell value={payroll.monthlyTax} onChange={(v) => setOverrideField(emp.id, "tax", v)} readOnly={!canEdit} />
                  </td>
                  {dynamicColumns.deduction.map((name) => (
                    <td key={`${emp.id}-ded-${name}`} className="text-right px-3 py-3">
                      <EditableCell
                        value={getCustomItemAmount(emp, name, "deduction")}
                        onChange={(v) => updateCustomItemAmount(emp, name, "deduction", v)}
                        readOnly={!canEdit}
                      />
                    </td>
                  ))}
                  <td className="text-right px-3 py-3 tabular-nums font-semibold" style={{ color: "hsl(var(--primary))" }}>{formatCurrency(payroll.netPay)}</td>
                  <td className="text-center px-3 py-3">
                    <div className="flex items-center justify-center gap-1">
                      <button onClick={() => openPayslip(emp)} className="p-1.5 rounded-lg hover:bg-muted transition-colors" title="ดูสลิปเงินเดือน"><Eye className="w-4 h-4 text-muted-foreground" /></button>
                      {canEdit && (
                        <button onClick={() => openCustomItems(emp)} className="p-1.5 rounded-lg hover:bg-muted transition-colors" title="แก้ไขรายการเพิ่มเติม"><Settings2 className="w-4 h-4 text-muted-foreground" /></button>
                      )}
                      <button onClick={async () => {
                        const { onProgress, onError } = createDownloadProgressToast(`กำลังดาวน์โหลดสลิปของ ${emp.firstName}`);
                        try {
                          const snap = snapshotMap[emp.id];
                          if (snap) {
                            // มีสลิปที่บันทึกไว้ (ร่าง/เผยแพร่) → ใช้ตัวเลขที่บันทึกไว้ ตรงกับแถวในตาราง
                            await exportPayslipPdfFromSnapshot(emp, snap, THAI_MONTHS[selectedMonth - 1], thaiYear, onProgress);
                          } else {
                            // ยังไม่บันทึกสลิป → คำนวณสดด้วยเงินเดือนที่มีผล ณ เดือนนี้ (ตรงกับแถวในตาราง)
                            await primePayrollExportData(selectedYear, selectedMonth);
                            const eff = effectiveSalaryFor(emp.id, selectedYear, selectedMonth);
                            const empX = eff != null ? { ...emp, salary: String(eff) } : emp;
                            await exportPayslipPdf(empX, THAI_MONTHS[selectedMonth - 1], thaiYear, onProgress);
                          }
                        } catch (e: any) {
                          onError(e?.message || "ดาวน์โหลดไม่สำเร็จ");
                        }
                      }} className="p-1.5 rounded-lg hover:bg-muted transition-colors" title="ส่งออก PDF"><FileText className="w-3.5 h-3.5 text-muted-foreground" /></button>
                    </div>
                  </td>
                </tr>
              ))}
              {paginatedData.length === 0 && (
                <tr><td colSpan={totalDynColSpan} className="text-center py-8 text-muted-foreground">ไม่พบข้อมูล</td></tr>
              )}
            </tbody>
            {paginatedData.length > 0 && (
              <tfoot>
                <tr className="border-t-2 font-semibold" style={{ background: "hsl(var(--muted) / 0.5)" }}>
                  <td className="pr-2 pl-1 py-3 sticky left-0 z-10 w-[40px] min-w-[40px]" style={{ background: "hsl(var(--muted))" }}></td>
                  <td className={`py-3 sticky left-[40px] z-10 whitespace-nowrap ${empColCollapsed ? "px-1 text-center" : "pl-2 pr-4"}`} style={{ background: "hsl(var(--muted))" }}>{empColCollapsed ? "รวม" : `รวมทั้งหมด (${filtered.length} คน)`}</td>
                  <td className="text-right px-3 py-3 tabular-nums">{formatCurrency(filtered.reduce((s, r) => s + r.payroll.salary, 0))}</td>
                  <td className="text-right px-3 py-3 tabular-nums">{formatCurrency(filtered.reduce((s, r) => s + r.payroll.otPay, 0))}</td>
                  <td className="text-right px-3 py-3 tabular-nums">{formatCurrency(filtered.reduce((s, r) => s + r.payroll.diligence, 0))}</td>
                  {dynamicColumns.income.map((name) => (
                    <td key={`tot-inc-${name}`} className="text-right px-3 py-3 tabular-nums">
                      {formatCurrency(filtered.reduce((s, { emp }) => s + getCustomItemAmount(emp, name, "income"), 0))}
                    </td>
                  ))}
                  <td className="text-right px-3 py-3 tabular-nums">{formatCurrency(filtered.reduce((s, r) => s + r.payroll.ssf, 0))}</td>
                  <td className="text-right px-3 py-3 tabular-nums">{formatCurrency(filtered.reduce((s, r) => s + r.payroll.monthlyTax, 0))}</td>
                  {dynamicColumns.deduction.map((name) => (
                    <td key={`tot-ded-${name}`} className="text-right px-3 py-3 tabular-nums">
                      {formatCurrency(filtered.reduce((s, { emp }) => s + getCustomItemAmount(emp, name, "deduction"), 0))}
                    </td>
                  ))}
                  <td className="text-right px-3 py-3 tabular-nums" style={{ color: "hsl(var(--primary))" }}>{formatCurrency(filtered.reduce((s, r) => s + r.payroll.netPay, 0))}</td>
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {/* Pagination */}
        {filtered.length > 0 && (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 border-t">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <span>แสดง</span>
              <select
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                className="px-2 py-1 rounded-lg border bg-muted/30 outline-none cursor-pointer text-sm"
              >
                {[10, 20, 50, 100].map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
              <span>รายการ จาก {filtered.length} รายการ</span>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPage <= 1}
                className="p-2 rounded-lg hover:bg-muted transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              {Array.from({ length: totalPages }, (_, i) => i + 1)
                .filter((p) => p === 1 || p === totalPages || Math.abs(p - currentPage) <= 1)
                .reduce<(number | "...")[]>((acc, p, i, arr) => {
                  if (i > 0 && p - (arr[i - 1]) > 1) acc.push("...");
                  acc.push(p);
                  return acc;
                }, [])
                .map((p, i) =>
                  p === "..." ? (
                    <span key={`ellipsis-${i}`} className="px-2 text-sm text-muted-foreground">...</span>
                  ) : (
                    <button
                      key={p}
                      onClick={() => setCurrentPage(p as number)}
                      className={`w-8 h-8 rounded-lg text-sm font-medium transition-colors ${
                        currentPage === p
                          ? "bg-primary text-primary-foreground"
                          : "hover:bg-muted"
                      }`}
                    >
                      {p}
                    </button>
                  )
                )}
              <button
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={currentPage >= totalPages}
                className="p-2 rounded-lg hover:bg-muted transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {selectedRow && (
        <PayslipDialog open={payslipOpen} onClose={() => setPayslipOpen(false)} emp={selectedRow.emp} config={payrollConfig} payroll={selectedRow.payroll} />
      )}

      {customItemsEmp && (
        <CustomItemsDialog open={customItemsOpen} onClose={() => setCustomItemsOpen(false)} emp={customItemsEmp} onSave={handleSaveCustomItems} />
      )}
    </div>
  );
};

export default Payroll;
