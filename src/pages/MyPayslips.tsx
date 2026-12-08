import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { usePageQuery } from "@/hooks/usePageQuery";
import { useAuth } from "@/contexts/AuthContext";
import { Receipt, FileText, Download, Eye } from "lucide-react";
import PayslipPdfPreviewDialog, { preloadPayslipPreview } from "@/components/payroll/PayslipPdfPreviewDialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { formatCurrency } from "@/utils/taxCalculation";
import { createDownloadProgressToast } from "@/utils/downloadToast";
import type { PayslipRow } from "@/hooks/usePayrollPeriod";
import { toast } from "sonner";
import { fetchEmployeePrivateRows } from "@/lib/employeePrivate";

const THAI_MONTHS = ["มกราคม","กุมภาพันธ์","มีนาคม","เมษายน","พฤษภาคม","มิถุนายน","กรกฎาคม","สิงหาคม","กันยายน","ตุลาคม","พฤศจิกายน","ธันวาคม"];

interface PeriodInfo { id: string; year: number; month: number; published_at: string | null; }
interface PayslipWithPeriod extends PayslipRow { period: PeriodInfo; }
interface EmployeeInfo { id: string; prefix: string; first_name: string; last_name: string; position: string; dept: string; national_id: string; }

const MyPayslips = () => {
  const { user } = useAuth();
  const [me, setMe] = useState<EmployeeInfo | null>(null);

  const [rows, setRows] = useState<PayslipWithPeriod[]>([]);
  const [selected, setSelected] = useState<PayslipWithPeriod | null>(null);
  const [previewRow, setPreviewRow] = useState<PayslipWithPeriod | null>(null);
  const [selectedYear, setSelectedYear] = useState<number | "all">("all");

  useEffect(() => { preloadPayslipPreview(); }, []);

  // Cached via React Query: revisiting this page renders instantly from cache and
  // only refetches in the background; 504s are retried before showing an error.
  // Resolves my employee record, then my published payslips.
  const { loading, error, refetch: fetchRows } = usePageQuery(
    ["my-payslips", user?.id ?? null],
    async () => {
      const meRes = await supabase
        .from("employees")
        .select("id, prefix, first_name, last_name, position, dept")
        .eq("user_id", user!.id)
        .maybeSingle();
      if (meRes.error) throw new Error(meRes.error.message || "โหลดสลิปไม่สำเร็จ");
      const meRow = ((meRes.data as any) || null) as EmployeeInfo | null;
      if (meRow?.id) {
        // เลขบัตรประชาชนอยู่ใน view employee_private (กรองตามสิทธิ์ — ของตัวเองเห็นเสมอ)
        const priv = await fetchEmployeePrivateRows(["national_id"]).catch(() => []);
        meRow.national_id = (priv.find((p) => p.id === meRow.id)?.national_id as string) || "";
      }
      if (!meRow?.id) return { me: meRow, rows: [] as PayslipWithPeriod[] };

      const res = await supabase
        .from("payslips")
        .select("*, period:payroll_periods!inner(id, year, month, status, published_at)")
        .eq("employee_id", meRow.id)
        .eq("payroll_periods.status", "published")
        .order("period(year)", { ascending: false })
        .order("period(month)", { ascending: false });
      if (res.error) throw new Error(res.error.message || "โหลดสลิปไม่สำเร็จ");
      return { me: meRow, rows: ((res.data as any) || []) as PayslipWithPeriod[] };
    },
    (d) => {
      setMe(d.me);
      setRows(d.rows);
    },
    { enabled: !!user?.id },
  );

  useEffect(() => {
    if (error) {
      console.error(error);
      toast.error("โหลดสลิปไม่สำเร็จ");
    }
  }, [error]);

  const meForExport = useMemo(() => me ? {
    prefix: me.prefix, firstName: me.first_name, lastName: me.last_name,
    position: me.position, dept: me.dept, nationalId: me.national_id,
  } : null, [me]);

  const downloadPdf = async (r: PayslipWithPeriod) => {
    if (!meForExport) return;
    const { onProgress, onError } = createDownloadProgressToast("กำลังดาวน์โหลดสลิป");
    try {
      const { exportPayslipPdfFromSnapshot } = await import("@/utils/exportPayroll");
      await exportPayslipPdfFromSnapshot(meForExport, r, THAI_MONTHS[r.period.month - 1], r.period.year + 543, onProgress);
    } catch (e: any) {
      onError(e?.message || "ดาวน์โหลดไม่สำเร็จ");
    }
  };

  // ปี (ค.ศ.) ที่มีสลิป เรียงใหม่สุดก่อน — แสดงเป็น พ.ศ. ในตัวกรอง
  const years = useMemo(
    () => Array.from(new Set(rows.map((r) => r.period.year))).sort((a, b) => b - a),
    [rows],
  );
  const displayRows = useMemo(
    () => (selectedYear === "all" ? rows : rows.filter((r) => r.period.year === selectedYear)),
    [rows, selectedYear],
  );

  // Realtime: refresh when periods/payslips change
  useEffect(() => {
    if (!me?.id) return;
    const ch = supabase
      .channel("my-payslips")
      .on("postgres_changes", { event: "*", schema: "public", table: "payroll_periods" }, () => {
        fetchRows();
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [me?.id, fetchRows]);

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-xl font-bold font-display">สลิปเงินเดือนของฉัน</h2>
          <p className="text-sm text-muted-foreground mt-0.5">รายการสลิปเงินเดือนที่บริษัทเผยแพร่แล้ว</p>
        </div>
        {rows.length > 0 && (
          <select
            value={String(selectedYear)}
            onChange={(e) => setSelectedYear(e.target.value === "all" ? "all" : Number(e.target.value))}
            className="px-3 py-2 text-sm rounded-xl border bg-muted/30 outline-none cursor-pointer"
          >
            <option value="all">ทุกปี</option>
            {years.map((y) => <option key={y} value={y}>พ.ศ. {y + 543}</option>)}
          </select>
        )}
      </div>

      {loading && <p className="text-sm text-muted-foreground">กำลังโหลด...</p>}

      {!loading && rows.length === 0 && (
        <div className="card-base p-8 text-center text-muted-foreground">
          <Receipt className="w-10 h-10 mx-auto mb-3 opacity-40" />
          <p>ยังไม่มีสลิปเงินเดือนที่เผยแพร่</p>
        </div>
      )}

      {rows.length > 0 && displayRows.length === 0 && (
        <div className="card-base p-8 text-center text-muted-foreground">
          <Receipt className="w-10 h-10 mx-auto mb-3 opacity-40" />
          <p>ไม่มีสลิปเงินเดือนในปี พ.ศ. {selectedYear !== "all" ? Number(selectedYear) + 543 : ""}</p>
        </div>
      )}

      {displayRows.length > 0 && (
        <div className="card-base overflow-hidden">
          {/* มือถือ: การ์ด grid 2 คอลัมน์ (สไตล์เดียวกับหน้าอื่น) */}
          <div className="md:hidden p-3">
            <div className="grid grid-cols-2 gap-3">
              {displayRows.map((r, idx) => (
                <div key={r.id} className="rounded-xl border border-border p-3 flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold truncate">{THAI_MONTHS[r.period.month - 1]} {r.period.year + 543}</p>
                    <span className="text-[10px] text-muted-foreground tabular-nums shrink-0">#{displayRows.length - idx}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[11px]">
                    <span className="text-muted-foreground">รายได้รวม</span>
                    <span className="text-right tabular-nums">{formatCurrency(Number(r.gross_pay))}</span>
                    <span className="text-muted-foreground">รวมหัก</span>
                    <span className="text-right tabular-nums">{formatCurrency(Number(r.total_deduct))}</span>
                    <span className="text-muted-foreground">สุทธิ</span>
                    <span className="text-right tabular-nums font-bold" style={{ color: "hsl(var(--primary))" }}>{formatCurrency(Number(r.net_pay))}</span>
                  </div>
                  <div className="flex items-center justify-center gap-1 pt-1 border-t border-border">
                    <button onClick={() => setPreviewRow(r)} className="p-1.5 rounded-lg hover:bg-muted" title="ดูตัวอย่าง PDF" aria-label="ดูตัวอย่าง PDF">
                      <Eye className="w-4 h-4" />
                    </button>
                    <button onClick={() => setSelected(r)} className="p-1.5 rounded-lg hover:bg-muted" title="ดูรายละเอียด" aria-label="ดูรายละเอียด">
                      <Receipt className="w-4 h-4" />
                    </button>
                    <button onClick={() => downloadPdf(r)} className="p-1.5 rounded-lg hover:bg-muted" title="ดาวน์โหลด PDF" aria-label="ดาวน์โหลด PDF">
                      <Download className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* คอม: ตาราง */}
          <table className="w-full text-sm hidden md:table">
            <thead style={{ background: "hsl(var(--muted))" }}>
              <tr>
                <th className="text-left px-4 py-3 font-semibold w-[56px]">ลำดับ</th>
                <th className="text-left px-4 py-3 font-semibold">ประจำเดือน</th>
                <th className="text-right px-3 py-3 font-semibold">รายได้รวม</th>
                <th className="text-right px-3 py-3 font-semibold">รวมหัก</th>
                <th className="text-right px-3 py-3 font-semibold">เงินได้สุทธิ</th>
                <th className="text-center px-3 py-3 font-semibold w-36">จัดการ</th>
              </tr>
            </thead>
            <tbody>
              {displayRows.map((r, idx) => (
                <tr key={r.id} className="border-t hover:bg-muted/30">
                  <td className="px-4 py-3 text-muted-foreground">{displayRows.length - idx}</td>
                  <td className="px-4 py-3">{THAI_MONTHS[r.period.month - 1]} {r.period.year + 543}</td>
                  <td className="text-right px-3 py-3 tabular-nums">{formatCurrency(Number(r.gross_pay))}</td>
                  <td className="text-right px-3 py-3 tabular-nums">{formatCurrency(Number(r.total_deduct))}</td>
                  <td className="text-right px-3 py-3 tabular-nums font-semibold" style={{ color: "hsl(var(--primary))" }}>
                    {formatCurrency(Number(r.net_pay))}
                  </td>
                  <td className="text-center px-3 py-3">
                    <div className="flex items-center justify-center gap-1">
                      <button onClick={() => setPreviewRow(r)} className="p-1.5 rounded-lg hover:bg-muted" title="ดูตัวอย่าง PDF" aria-label="ดูตัวอย่าง PDF">
                        <Eye className="w-4 h-4" />
                      </button>
                      <button onClick={() => setSelected(r)} className="p-1.5 rounded-lg hover:bg-muted" title="ดูรายละเอียด" aria-label="ดูรายละเอียด">
                        <Receipt className="w-4 h-4" />
                      </button>
                      <button onClick={() => downloadPdf(r)} className="p-1.5 rounded-lg hover:bg-muted" title="ดาวน์โหลด PDF" aria-label="ดาวน์โหลด PDF">
                        <Download className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {previewRow && meForExport && (
        <PayslipPdfPreviewDialog
          open={!!previewRow}
          onOpenChange={(v) => { if (!v) setPreviewRow(null); }}
          title={`สลิป ${THAI_MONTHS[previewRow.period.month - 1]} ${previewRow.period.year + 543}`}
          build={async () => {
            const { buildPayslipPdfBlobFromSnapshot } = await import("@/utils/exportPayroll");
            return buildPayslipPdfBlobFromSnapshot(meForExport, previewRow, THAI_MONTHS[previewRow.period.month - 1], previewRow.period.year + 543);
          }}
        />
      )}

      {selected && (
        <Dialog open={!!selected} onOpenChange={() => setSelected(null)}>
          <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 pb-[10px]">
                <Receipt className="w-5 h-5" style={{ color: "hsl(var(--primary))" }} />
                สลิป {THAI_MONTHS[selected.period.month - 1]} {selected.period.year + 543}
              </DialogTitle>
              <DialogDescription className="sr-only">รายละเอียดสลิปเงินเดือน</DialogDescription>
            </DialogHeader>
            <div className="space-y-3 text-sm">
              <Row label="เงินเดือน" value={formatCurrency(Number(selected.base_salary))} />
              <Row label={`ค่าล่วงเวลา (${selected.ot_hours} ชม.)`} value={formatCurrency(Number(selected.ot_pay))} />
              <Row label="เบี้ยขยัน" value={formatCurrency(Number(selected.diligence))} />
              {(selected.custom_items || []).filter((i) => i.type === "income").map((i) => (
                <Row key={i.id} label={i.name} value={formatCurrency(i.amount)} />
              ))}
              <div className="border-t pt-2"><Row label="รวมรายได้" value={formatCurrency(Number(selected.gross_pay))} bold /></div>
              <div className="border-t pt-2">
                <Row label="ประกันสังคม" value={formatCurrency(Number(selected.ssf))} />
                <Row label="ภาษีหัก ณ ที่จ่าย" value={formatCurrency(Number(selected.tax))} />
                {(selected.custom_items || []).filter((i) => i.type === "deduction").map((i) => (
                  <Row key={i.id} label={i.name} value={formatCurrency(i.amount)} />
                ))}
                <Row label="รวมหัก" value={formatCurrency(Number(selected.total_deduct))} bold />
              </div>
              <div className="p-3 rounded-xl flex justify-between items-center" style={{ background: "hsl(var(--primary) / 0.08)" }}>
                <span className="font-semibold" style={{ color: "hsl(var(--primary))" }}>เงินได้สุทธิ</span>
                <span className="text-xl font-bold" style={{ color: "hsl(var(--primary))" }}>฿{formatCurrency(Number(selected.net_pay))}</span>
              </div>
              <Button
                className="w-full"
                onClick={async () => {
                  if (!meForExport) return;
                  const { onProgress, onError } = createDownloadProgressToast("กำลังดาวน์โหลดสลิป");
                  try {
                    const { exportPayslipPdfFromSnapshot } = await import("@/utils/exportPayroll");
                    await exportPayslipPdfFromSnapshot(meForExport!, selected, THAI_MONTHS[selected.period.month - 1], selected.period.year + 543, onProgress);
                  } catch (e: any) {
                    onError(e?.message || "ดาวน์โหลดไม่สำเร็จ");
                  }
                }}
              >
                <FileText className="w-4 h-4 mr-1.5" /> ดาวน์โหลด PDF
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
};

function Row({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <div className={`flex justify-between ${bold ? "font-semibold" : ""}`}>
      <span className="text-muted-foreground">{label}</span>
      <span>{value}</span>
    </div>
  );
}

export default MyPayslips;
