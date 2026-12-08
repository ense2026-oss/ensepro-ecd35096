import { useEffect, useState } from "react";
import { TriangleAlert } from "lucide-react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";

interface DeleteEmployeeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** ชื่อที่แสดงในข้อความ เช่น "นายสมชาย ใจดี" */
  employeeName: string;
  /** ข้อความที่ต้องพิมพ์ยืนยันก่อนลบ (ชื่อ นามสกุล ไม่รวมคำนำหน้า) ถ้าไม่ส่งมาจะพิมพ์ "ลบ" แทน */
  confirmText?: string;
  onConfirm: () => void;
  /** ถ้าส่งมา จะมีปุ่ม "ตั้งเป็นพ้นสภาพแทน" เป็นทางเลือกที่ไม่ทำให้ข้อมูลหาย */
  onMarkInactive?: () => void;
}

const normalize = (s: string) => s.replace(/\s+/g, " ").trim();

const DeleteEmployeeDialog = ({
  open, onOpenChange, employeeName, confirmText, onConfirm, onMarkInactive,
}: DeleteEmployeeDialogProps) => {
  const required = normalize(confirmText || "") || "ลบ";
  const [typed, setTyped] = useState("");

  // เปิดใหม่ทุกครั้งต้องพิมพ์ใหม่ — กันกดซ้ำจากค่าที่ค้างจากการลบคนก่อนหน้า
  useEffect(() => { if (open) setTyped(""); }, [open, employeeName]);

  const matches = normalize(typed) === required;

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2 text-destructive">
            <TriangleAlert className="w-5 h-5" /> ยืนยันการลบพนักงาน
          </AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-3 text-sm text-muted-foreground">
              <p>
                คุณกำลังจะลบ <span className="font-semibold text-foreground">{employeeName}</span> ออกจากระบบถาวร
              </p>
              <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 space-y-1">
                <p className="font-medium text-foreground">ข้อมูลที่จะหายไปพร้อมกัน</p>
                <ul className="list-disc pl-5 text-xs space-y-0.5">
                  <li>บัญชีเข้าสู่ระบบและสิทธิ์การใช้งาน</li>
                  <li>ประวัติเวลาเข้างาน การลา และ OT</li>
                  <li>ประวัติการศึกษา ประวัติการทำงาน และรายการเงินเดือนเฉพาะบุคคล</li>
                  <li>รหัสสแกนหน้า (Face Scan ID)</li>
                </ul>
                <p className="text-xs pt-1">
                  ลบแล้ว<span className="font-semibold text-foreground">กู้คืนจากหน้าเว็บไม่ได้</span> ต้องย้อนฐานข้อมูลจาก backup
                  ซึ่งกระทบข้อมูลของทุกคน
                </p>
              </div>
              {onMarkInactive && (
                <p className="text-xs">
                  ถ้าแค่พนักงานลาออก แนะนำให้ <span className="font-semibold text-foreground">ตั้งเป็นพ้นสภาพ</span> แทนการลบ ข้อมูลและประวัติจะยังอยู่ครบ
                </p>
              )}
              <div className="space-y-1.5 pt-1">
                <label className="text-xs font-medium text-foreground">
                  พิมพ์ <span className="font-mono rounded bg-muted px-1.5 py-0.5">{required}</span> เพื่อยืนยัน
                </label>
                <input
                  type="text"
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={required}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-border bg-background text-foreground outline-none focus:ring-2 focus:ring-destructive/30"
                />
              </div>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="gap-2 sm:gap-0">
          <AlertDialogCancel>ยกเลิก</AlertDialogCancel>
          {onMarkInactive && (
            <AlertDialogAction
              onClick={onMarkInactive}
              className="bg-secondary text-secondary-foreground hover:bg-secondary/80"
            >
              ตั้งเป็นพ้นสภาพแทน
            </AlertDialogAction>
          )}
          <AlertDialogAction
            onClick={onConfirm}
            disabled={!matches}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90 disabled:opacity-50 disabled:pointer-events-none"
          >
            ลบถาวร
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

export default DeleteEmployeeDialog;
