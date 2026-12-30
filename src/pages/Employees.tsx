import { useState, useMemo, useRef } from "react";
import { useNavigate } from "react-router-dom";
import {
  Search, Plus, Download, Upload, MoreHorizontal, Eye, Edit, Trash2, LogIn,
  Phone, Mail, MapPin, ChevronLeft, ChevronRight, ListFilter, Loader2,
} from "lucide-react";
import { useIsMobile } from "@/hooks/use-mobile";
import { useEmployees } from "@/contexts/EmployeeContext";
import { useOrg } from "@/contexts/OrgContext";
import { useAuth } from "@/contexts/AuthContext";
import { useImpersonation } from "@/contexts/ImpersonationContext";
import { useRoleOptions, matchRoleOption, roleDisplayName } from "@/hooks/useRoleOptions";
import { formatThaiDate, formatThaiDateNumeric } from "@/utils/thaiDate";
import type { Position } from "@/contexts/OrgContext";
import type { Employee } from "@/contexts/EmployeeContext";
import EmployeeFormDialog from "@/components/employees/EmployeeFormDialog";
import DeleteEmployeeDialog from "@/components/employees/DeleteEmployeeDialog";
import ImportEmployeesDialog from "@/components/employees/ImportEmployeesDialog";
import ExportEmployeesDialog from "@/components/employees/ExportEmployeesDialog";
import EmployeeStatsCards from "@/components/employees/EmployeeStatsCards";
import EmployeeAvatar from "@/components/ui/employee-avatar";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogBody, DialogFooter } from "@/components/ui/dialog";
import { toast } from "sonner";

const statusConfig: Record<string, { label: string; className: string }> = {
  active: { label: "ทำงานปกติ", className: "badge-present" },
  leave: { label: "ลาพัก", className: "badge-leave" },
  inactive: { label: "พ้นสภาพ", className: "badge-absent" },
};

const PAGE_SIZE_OPTIONS = [10, 20, 25, 50, 100];

// ผู้บริหาร = role executive หรือ แผนก "ผู้บริหาร" (ซ่อนจากรายชื่อพนักงานเป็นค่าเริ่มต้น)
const isExecutive = (e: Employee) =>
  (e.role || "").toLowerCase() === "executive" || (e.dept || "").trim() === "ผู้บริหาร";

const Employees = () => {
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const { employees, addEmployee, updateEmployee, deleteEmployee } = useEmployees();
  const { affiliations } = useOrg();
  const { role, currentUser } = useAuth();
  const { startImpersonation, prefetchImpersonation } = useImpersonation();
  // Warm the target's session on hover so the actual Login as click is instant.
  const prefetchTimer = useRef<ReturnType<typeof setTimeout>>();
  const schedulePrefetch = (id: string) => {
    clearTimeout(prefetchTimer.current);
    prefetchTimer.current = setTimeout(() => prefetchImpersonation(id), 120);
  };
  const cancelPrefetch = () => clearTimeout(prefetchTimer.current);
  const isAdmin = role === "admin";
  const allRoleOptions = useRoleOptions();
  // สิทธิ์ที่เลือกได้ในตาราง (ไม่ให้ตั้งเป็น Admin จากตรงนี้ — จัดการใน ตั้งค่า → ผู้ดูแลระบบ)
  const roleOptions = allRoleOptions.filter((o) => o.value.toLowerCase() !== "admin");
  const [roleSavingId, setRoleSavingId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [selectedDept, setSelectedDept] = useState("all");
  const [selectedPosition, setSelectedPosition] = useState("all");
  const [selectedStatus, setSelectedStatus] = useState("active");
  const [viewMode, setViewMode] = useState<"table" | "card">("table");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  // Dialog states
  const [formOpen, setFormOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletingEmployee, setDeletingEmployee] = useState<Employee | null>(null);
  const [loginAsEmployee, setLoginAsEmployee] = useState<Employee | null>(null);
  const [loginAsLoading, setLoginAsLoading] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [filterDialogOpen, setFilterDialogOpen] = useState(false);

  // Exclude admins — they are managed in Settings → ผู้ดูแลระบบ
  const nonAdmins = useMemo(
    () => employees.filter((e) => (e.role || "").toLowerCase() !== "admin"),
    [employees]
  );
  // ซ่อนผู้บริหารเป็นค่าเริ่มต้น มีปุ่มสลับ "แสดงผู้บริหาร" ให้กดดู/จัดการได้
  const [showExecutives, setShowExecutives] = useState(false);
  const execCount = useMemo(() => nonAdmins.filter(isExecutive).length, [nonAdmins]);
  const visibleBase = useMemo(
    () => (showExecutives ? nonAdmins : nonAdmins.filter((e) => !isExecutive(e))),
    [nonAdmins, showExecutives]
  );
  // Departments come from the canonical affiliations defined in Settings, not from
  // free-text employee.dept values (which may contain stale/legacy entries).
  // ไม่แสดงสังกัด "ผู้บริหาร" ในตัวกรอง (มีปุ่ม "ซ่อนผู้บริหาร" แยกอยู่แล้ว)
  const depts = useMemo(
    () => ["all", ...affiliations.map((a) => a.name).filter((n) => (n || "").trim() !== "ผู้บริหาร")],
    [affiliations]
  );
  const positions = useMemo(() => {
    const flatten = (list: Position[]): string[] =>
      list.flatMap((p) => [p.name, ...(p.children ? flatten(p.children) : [])]);
    if (selectedDept === "all") {
      const names = affiliations
        .filter((a) => (a.name || "").trim() !== "ผู้บริหาร")
        .flatMap((a) => flatten(a.positions));
      return ["all", ...Array.from(new Set(names))];
    }
    const aff = affiliations.find((a) => a.name === selectedDept);
    return ["all", ...Array.from(new Set(aff ? flatten(aff.positions) : []))];
  }, [affiliations, selectedDept]);
  const filtered = useMemo(() => visibleBase.filter((e) => {
    const q = search.trim().toLowerCase();
    const matchSearch =
      !q ||
      `${e.prefix}${e.firstName} ${e.lastName}`.toLowerCase().includes(q) ||
      `${e.firstName} ${e.lastName}`.toLowerCase().includes(q) ||
      (e.nickname || "").toLowerCase().includes(q) ||
      e.position.toLowerCase().includes(q) ||
      e.email.toLowerCase().includes(q);
    const matchDept = selectedDept === "all" || e.dept === selectedDept;
    const matchPos = selectedPosition === "all" || e.position === selectedPosition;
    const matchStatus = selectedStatus === "all" || e.status === selectedStatus;
    return matchSearch && matchDept && matchPos && matchStatus;
  }), [visibleBase, search, selectedDept, selectedPosition, selectedStatus]);

  // Stats
  const stats = useMemo(() => ({
    total: filtered.length,
    active: filtered.filter((e) => e.status === "active").length,
    onLeave: filtered.filter((e) => e.status === "leave").length,
    inactive: filtered.filter((e) => e.status === "inactive").length,
    departments: new Set(filtered.map((e) => e.dept).filter(Boolean)).size,
  }), [filtered]);

  // Pagination
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedData = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  // Reset page on filter change
  const handleSearch = (val: string) => { setSearch(val); setCurrentPage(1); };
  const handleDeptChange = (val: string) => { setSelectedDept(val); setSelectedPosition("all"); setCurrentPage(1); };
  const handlePositionChange = (val: string) => { setSelectedPosition(val); setCurrentPage(1); };
  const handleStatusChange = (val: string) => { setSelectedStatus(val); setCurrentPage(1); };
  const handlePageSizeChange = (val: string) => { setPageSize(Number(val)); setCurrentPage(1); };

  const handleAdd = () => { setEditingEmployee(null); setFormOpen(true); };
  const handleEdit = (emp: Employee) => { setEditingEmployee(emp); setFormOpen(true); };
  const handleDeleteClick = (emp: Employee) => { setDeletingEmployee(emp); setDeleteOpen(true); };

  const canLoginAs = (emp: Employee) =>
    isAdmin && !!emp.userId && emp.id !== currentUser?.employeeId && !emp.isProtected;

  // เข้าสู่ระบบในฐานะพนักงานทันที ไม่มี dialog ยืนยัน (startImpersonation จะ reload
  // ไปหน้า /dashboard ในฐานะคนนั้นเอง จึงได้สิทธิ์ของคนนั้นครบสมบูรณ์)
  const handleLoginAsClick = async (emp: Employee) => {
    if (loginAsLoading) return; // กันดับเบิลคลิก
    setLoginAsEmployee(emp);
    setLoginAsLoading(true);
    const { error } = await startImpersonation(emp.id);
    if (error) {
      setLoginAsLoading(false);
      setLoginAsEmployee(null);
      toast.error(error);
    }
    // สำเร็จ: startImpersonation จะ redirect เอง ไม่ต้องทำอะไรต่อ
  };

  // เปลี่ยนสิทธิ์ใช้งาน (RBAC role) ของพนักงานจากในตาราง — updateEmployee จะซิงก์ไป user_roles ให้
  const handleRoleChange = async (emp: Employee, newValue: string) => {
    if (!newValue || newValue === emp.role || roleSavingId) return;
    setRoleSavingId(emp.id);
    try {
      await updateEmployee(emp.id, { role: newValue });
      toast.success(`ตั้งสิทธิ์ของ ${emp.firstName} เป็น "${roleDisplayName(newValue)}" แล้ว`);
    } catch (e: any) {
      toast.error("เปลี่ยนสิทธิ์ไม่สำเร็จ: " + (e?.message || "เกิดข้อผิดพลาด"));
    } finally {
      setRoleSavingId(null);
    }
  };

  const handleFormSave = async (data: Omit<Employee, "id" | "education" | "workHistory">, opts?: { salaryEffective?: { year: number; month: number } }) => {
    if (editingEmployee) {
      await updateEmployee(editingEmployee.id, data, opts);
      toast.success("แก้ไขข้อมูลพนักงานสำเร็จ");
    } else {
      await addEmployee({ ...data, education: [], workHistory: [] } as Omit<Employee, "id">);
      toast.success("เพิ่มพนักงานสำเร็จ");
    }
  };

  // ทางเลือกแทนการลบ: ตั้งเป็นพ้นสภาพ ข้อมูลและประวัติทั้งหมดยังอยู่
  const handleMarkInactive = async () => {
    if (!deletingEmployee) return;
    try {
      await updateEmployee(deletingEmployee.id, { status: "inactive" });
      toast.success(`ตั้ง ${deletingEmployee.firstName} เป็นพ้นสภาพแล้ว`);
    } catch (err: any) {
      toast.error("ตั้งเป็นพ้นสภาพไม่สำเร็จ: " + (err?.message || "เกิดข้อผิดพลาด"));
    } finally {
      setDeleteOpen(false);
      setDeletingEmployee(null);
    }
  };

  const handleDeleteConfirm = async () => {
    if (deletingEmployee) {
      try {
        await deleteEmployee(deletingEmployee.id);
        toast.success("ลบพนักงานสำเร็จ");
      } catch (err: any) {
        toast.error("ลบพนักงานไม่สำเร็จ: " + (err?.message || "เกิดข้อผิดพลาด"));
      } finally {
        setDeleteOpen(false);
        setDeletingEmployee(null);
      }
    }
  };

  const getPageNumbers = () => {
    const pages: (number | "...")[] = [];
    if (totalPages <= 7) {
      for (let i = 1; i <= totalPages; i++) pages.push(i);
    } else {
      pages.push(1);
      if (safePage > 3) pages.push("...");
      for (let i = Math.max(2, safePage - 1); i <= Math.min(totalPages - 1, safePage + 1); i++) pages.push(i);
      if (safePage < totalPages - 2) pages.push("...");
      pages.push(totalPages);
    }
    return pages;
  };

  const showAsCards = isMobile || viewMode === "card";

  // A JSX value, NOT a component defined inside render: a nested component gets a
  // new identity every render, so React remounts the whole subtree on each
  // keystroke and the search input loses focus (you could only type one character
  // at a time on mobile). As an inline element it reconciles in place.
  const filterControls = (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <input type="text" placeholder="ค้นหาชื่อ, ชื่อเล่น, ตำแหน่ง, อีเมล..." value={search} onChange={(e) => handleSearch(e.target.value)}
          className="w-full pl-10 pr-4 py-2.5 text-sm rounded-xl border bg-muted/30 outline-none focus:ring-2 transition-all" />
      </div>
      <select value={selectedDept} onChange={(e) => handleDeptChange(e.target.value)}
        className="w-full px-3 py-2.5 text-sm rounded-xl border bg-muted/30 outline-none cursor-pointer">
        {depts.map((d) => <option key={d} value={d}>{d === "all" ? "เลือกงาน" : d}</option>)}
      </select>
      <select value={selectedPosition} onChange={(e) => handlePositionChange(e.target.value)}
        disabled={selectedDept === "all"}
        className="w-full px-3 py-2.5 text-sm rounded-xl border bg-muted/30 outline-none cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed">
        {positions.map((p) => <option key={p} value={p}>{p === "all" ? (selectedDept === "all" ? "เลือกงานก่อน" : "ทุกตำแหน่ง") : p}</option>)}
      </select>
      <select value={selectedStatus} onChange={(e) => handleStatusChange(e.target.value)}
        className="w-full px-3 py-2.5 text-sm rounded-xl border bg-muted/30 outline-none cursor-pointer">
        <option value="all">ทุกสถานะ</option>
        <option value="active">ทำงานปกติ</option>
        <option value="leave">ลาพัก</option>
        <option value="inactive">พ้นสภาพ</option>
      </select>
      {execCount > 0 && (
        <label className="flex items-center gap-2 px-1 py-1.5 cursor-pointer select-none">
          <input type="checkbox" checked={showExecutives} onChange={(e) => setShowExecutives(e.target.checked)} className="w-4 h-4 accent-primary" />
          <span className="text-sm">แสดงผู้บริหารในรายชื่อ ({execCount})</span>
        </label>
      )}
    </div>
  );

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-row items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-bold font-display">รายชื่อพนักงาน</h2>
          <p className="hidden sm:block text-sm text-muted-foreground mt-0.5">พนักงานทั้งหมด {visibleBase.length} คน{!showExecutives && execCount > 0 ? ` (ซ่อนผู้บริหาร ${execCount})` : ""}</p>
        </div>
        <div className="flex items-center gap-2">
          {isMobile && (
            <button onClick={() => setFilterDialogOpen(true)} aria-label="ตัวกรอง" title="ตัวกรอง"
              className="flex items-center justify-center gap-2 h-10 w-10 rounded-xl border text-sm font-medium hover:bg-muted transition-colors">
              <ListFilter className="w-4 h-4" />
            </button>
          )}
          <button onClick={() => setImportOpen(true)} aria-label="นำเข้า" title="นำเข้า" className="flex items-center justify-center gap-2 h-10 w-10 sm:w-auto sm:px-3 sm:py-2 rounded-xl border text-sm font-medium hover:bg-muted transition-colors">
            <Upload className="w-4 h-4" /> <span className="hidden sm:inline">นำเข้า</span>
          </button>
          <button onClick={() => setExportOpen(true)} aria-label="Export" title="Export" className="flex items-center justify-center gap-2 h-10 w-10 sm:w-auto sm:px-3 sm:py-2 rounded-xl border text-sm font-medium hover:bg-muted transition-colors">
            <Download className="w-4 h-4" /> <span className="hidden sm:inline">Export</span>
          </button>
          <button onClick={handleAdd} aria-label="เพิ่มพนักงาน" title="เพิ่มพนักงาน" className="flex items-center justify-center gap-2 h-10 w-10 sm:w-auto sm:px-4 sm:py-2 rounded-xl text-sm font-bold transition-all"
            style={{ background: "linear-gradient(135deg, hsl(var(--primary)), hsl(31 100% 60%))", color: "hsl(var(--primary-foreground))", boxShadow: "0 4px 12px hsl(var(--primary) / 0.3)" }}>
            <Plus className="w-4 h-4" /> <span className="hidden sm:inline">เพิ่มพนักงาน</span>
          </button>
        </div>
      </div>

      {/* Stats */}
      <EmployeeStatsCards {...stats} />

      {/* Filters — desktop only */}
      <div className="hidden sm:block card-base p-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <input type="text" placeholder="ค้นหาชื่อ, ชื่อเล่น, ตำแหน่ง, อีเมล..." value={search} onChange={(e) => handleSearch(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 text-sm rounded-xl border bg-muted/30 outline-none focus:ring-2 transition-all" />
          </div>
          <select value={selectedDept} onChange={(e) => handleDeptChange(e.target.value)}
            className="px-3 py-2.5 text-sm rounded-xl border bg-muted/30 outline-none cursor-pointer">
            {depts.map((d) => <option key={d} value={d}>{d === "all" ? "เลือกงาน" : d}</option>)}
          </select>
          <select value={selectedPosition} onChange={(e) => handlePositionChange(e.target.value)}
            disabled={selectedDept === "all"}
            className="px-3 py-2.5 text-sm rounded-xl border bg-muted/30 outline-none cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed">
            {positions.map((p) => <option key={p} value={p}>{p === "all" ? (selectedDept === "all" ? "เลือกงานก่อน" : "ทุกตำแหน่ง") : p}</option>)}
          </select>
          <select value={selectedStatus} onChange={(e) => handleStatusChange(e.target.value)}
            className="px-3 py-2.5 text-sm rounded-xl border bg-muted/30 outline-none cursor-pointer">
            <option value="all">ทุกสถานะ</option>
            <option value="active">ทำงานปกติ</option>
            <option value="leave">ลาพัก</option>
            <option value="inactive">พ้นสภาพ</option>
          </select>
          <div className="hidden md:flex items-center gap-1 border rounded-xl p-1">
            <button onClick={() => setViewMode("table")}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${viewMode === "table" ? "text-primary-foreground" : "text-muted-foreground"}`}
              style={{ background: viewMode === "table" ? "hsl(var(--primary))" : "transparent" }}>ตาราง</button>
            <button onClick={() => setViewMode("card")}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${viewMode === "card" ? "text-primary-foreground" : "text-muted-foreground"}`}
              style={{ background: viewMode === "card" ? "hsl(var(--primary))" : "transparent" }}>การ์ด</button>
          </div>
          {execCount > 0 && (
            <button
              onClick={() => setShowExecutives((v) => !v)}
              title={showExecutives ? "ซ่อนผู้บริหารจากรายชื่อ" : "แสดงผู้บริหารในรายชื่อ"}
              className={`px-3 py-2.5 rounded-xl border text-sm font-medium whitespace-nowrap transition-colors ${showExecutives ? "text-primary-foreground" : "hover:bg-muted"}`}
              style={showExecutives ? { background: "hsl(var(--primary))", borderColor: "hsl(var(--primary))" } : undefined}
            >
              {showExecutives ? "ซ่อนผู้บริหาร" : `แสดงผู้บริหาร (${execCount})`}
            </button>
          )}
        </div>
      </div>

      {/* Mobile Filter Dialog */}
      <Dialog open={filterDialogOpen} onOpenChange={setFilterDialogOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>ตัวกรอง</DialogTitle>
            <DialogDescription className="sr-only">ตัวกรองรายชื่อพนักงาน</DialogDescription>
          </DialogHeader>
          <DialogBody>
            {filterControls}
          </DialogBody>
          <DialogFooter>
            <button onClick={() => setFilterDialogOpen(false)} className="w-full sm:w-auto px-4 py-2 rounded-xl text-sm font-medium bg-primary text-primary-foreground hover:bg-primary/90 transition-colors">
              แสดงผล
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Table View */}
      {!isMobile && viewMode === "table" && (
        <div className="card-base overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b" style={{ borderColor: "hsl(var(--border))" }}>
                  {["ลำดับ", "พนักงาน", "แผนก / ตำแหน่ง", "ประเภท", "เริ่มงาน", "สถานะ", "สิทธิ์ใช้งาน", ""].map((h) => (
                    <th key={h} className={`py-3.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide whitespace-nowrap ${h === "ลำดับ" ? "text-right pr-2 pl-1 w-10" : h === "พนักงาน" ? "text-left pl-2 pr-4" : "text-left px-4"}`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {paginatedData.map((emp, idx) => {
                  const sc = statusConfig[emp.status];
                  const displayName = `${emp.prefix}${emp.firstName} ${emp.lastName}`;
                  return (
                    <tr key={emp.id} className="border-b hover:bg-muted/30 transition-colors" style={{ borderColor: "hsl(var(--border))" }}>
                      <td className="text-right pr-2 pl-1 py-3.5 text-sm text-muted-foreground w-10">{(safePage - 1) * pageSize + idx + 1}</td>
                      <td className="pl-2 pr-4 py-3.5">
                        <div className="flex items-center gap-3">
                          <EmployeeAvatar photoUrl={emp.photoUrl} avatar={emp.avatar} avatarColor={emp.avatarColor} avatarTextColor={emp.avatarTextColor} firstName={emp.firstName} size="sm" rounded="full" />
                          <div>
                            <p className="text-sm font-semibold">{displayName}</p>
                            <p className="text-xs text-muted-foreground">({emp.nickname})</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="text-sm font-medium">{emp.dept}</p>
                        <p className="text-xs text-muted-foreground">{emp.position}</p>
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="text-xs px-2 py-1 rounded-lg font-medium" style={{ background: "hsl(var(--muted))" }}>{emp.employeeType}</span>
                      </td>
                      <td className="px-4 py-3.5 text-sm text-muted-foreground whitespace-nowrap">{formatThaiDateNumeric(emp.startDate)}</td>
                      <td className="px-4 py-3.5"><span className={sc?.className}>{sc?.label}</span></td>
                      <td className="px-4 py-3.5">
                        {isAdmin ? (
                          <Select value={emp.role} onValueChange={(v) => handleRoleChange(emp, v)} disabled={roleSavingId === emp.id}>
                            <SelectTrigger className="w-[150px] h-8 text-xs">
                              {/* แสดงเฉพาะชื่อสิทธิ์ (ส่วนหน้า " — ") ไม่โชว์คำอธิบายหลังขีด */}
                              {roleSavingId === emp.id
                                ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                : <span className="truncate">{matchRoleOption(allRoleOptions, emp.role)?.label?.split(" — ")[0] ?? roleDisplayName(emp.role)}</span>}
                            </SelectTrigger>
                            <SelectContent>
                              {roleOptions.map((o) => (
                                <SelectItem key={o.value} value={o.value} className="text-xs">{o.label}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : (
                          <span className="text-xs px-2 py-1 rounded-lg font-medium" style={{ background: "hsl(var(--primary-light))", color: "hsl(var(--primary))" }}>
                            {matchRoleOption(allRoleOptions, emp.role)?.label?.split(" — ")[0] ?? roleDisplayName(emp.role)}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-1">
                          <button onClick={() => navigate(`/employees/${emp.id}`)} className="p-1.5 rounded-lg hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"><Eye className="w-4 h-4" /></button>
                          <button onClick={() => handleEdit(emp)} className="p-1.5 rounded-lg hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"><Edit className="w-4 h-4" /></button>
                          {canLoginAs(emp) && (
                            <button onClick={() => handleLoginAsClick(emp)} onMouseEnter={() => schedulePrefetch(emp.id)} onMouseLeave={cancelPrefetch} onFocus={() => prefetchImpersonation(emp.id)} disabled={loginAsLoading} title="เข้าสู่ระบบในฐานะพนักงาน" className="p-1.5 rounded-lg hover:bg-muted transition-colors text-muted-foreground hover:text-foreground disabled:opacity-50 disabled:pointer-events-none">{loginAsLoading && loginAsEmployee?.id === emp.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4" />}</button>
                          )}
                          <button onClick={() => handleDeleteClick(emp)} className="p-1.5 rounded-lg hover:bg-destructive/10 transition-colors text-muted-foreground hover:text-destructive"><Trash2 className="w-4 h-4" /></button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer */}
          <div className="flex flex-col sm:flex-row items-center justify-between px-4 py-3 gap-3 border-t" style={{ borderColor: "hsl(var(--border))" }}>
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <span>แสดง</span>
              <Select value={String(pageSize)} onValueChange={handlePageSizeChange}>
                <SelectTrigger className="w-[70px] h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PAGE_SIZE_OPTIONS.map((s) => (
                    <SelectItem key={s} value={String(s)}>{s}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <span>จาก {filtered.length} รายการ</span>
            </div>

            <div className="flex items-center gap-1">
              <button onClick={() => setCurrentPage((p) => Math.max(1, p - 1))} disabled={safePage <= 1}
                className="p-1.5 rounded-lg border text-muted-foreground hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed transition-colors">
                <ChevronLeft className="w-4 h-4" />
              </button>
              {getPageNumbers().map((pg, i) =>
                pg === "..." ? (
                  <span key={`e${i}`} className="px-2 text-muted-foreground text-sm">...</span>
                ) : (
                  <button key={pg} onClick={() => setCurrentPage(pg as number)}
                    className={`min-w-[32px] h-8 rounded-lg text-xs font-medium transition-colors ${
                      safePage === pg
                        ? "text-primary-foreground"
                        : "text-muted-foreground hover:bg-muted"
                    }`}
                    style={safePage === pg ? { background: "hsl(var(--primary))" } : undefined}>
                    {pg}
                  </button>
                )
              )}
              <button onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))} disabled={safePage >= totalPages}
                className="p-1.5 rounded-lg border text-muted-foreground hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed transition-colors">
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Card View */}
      {showAsCards && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">
            {paginatedData.map((emp) => {
              const sc = statusConfig[emp.status];
              const displayName = `${emp.firstName} ${emp.lastName}`;
              return (
                <div key={emp.id} className="card-base p-3 sm:p-5 flex flex-col gap-2 sm:gap-3 animate-fade-in">
                  <div className="flex items-start justify-between">
                    <EmployeeAvatar photoUrl={emp.photoUrl} avatar={emp.avatar} avatarColor={emp.avatarColor} avatarTextColor={emp.avatarTextColor} firstName={emp.firstName} size="sm" rounded="full" />
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button className="p-1.5 rounded-lg hover:bg-muted transition-colors text-muted-foreground"><MoreHorizontal className="w-4 h-4" /></button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => navigate(`/employees/${emp.id}`)}><Eye className="w-4 h-4 mr-2" /> ดูข้อมูล</DropdownMenuItem>
                        <DropdownMenuItem onClick={() => handleEdit(emp)}><Edit className="w-4 h-4 mr-2" /> แก้ไข</DropdownMenuItem>
                        {canLoginAs(emp) && (
                          <DropdownMenuItem onClick={() => handleLoginAsClick(emp)} onMouseEnter={() => schedulePrefetch(emp.id)} onMouseLeave={cancelPrefetch}><LogIn className="w-4 h-4 mr-2" /> เข้าสู่ระบบในฐานะพนักงาน</DropdownMenuItem>
                        )}
                        <DropdownMenuItem onClick={() => handleDeleteClick(emp)} className="text-destructive focus:text-destructive"><Trash2 className="w-4 h-4 mr-2" /> ลบ</DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-bold text-sm">{displayName}</p>
                      <span className={sc?.className}>{sc?.label}</span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">{emp.position}</p>
                    <p className="text-xs font-medium mt-0.5" style={{ color: "hsl(var(--primary))" }}>{emp.dept}</p>
                  </div>
                  <div className="space-y-1.5 pt-2 border-t" style={{ borderColor: "hsl(var(--border))" }}>
                    <div className="flex items-center gap-2 text-xs text-muted-foreground"><Phone className="w-3.5 h-3.5" />{emp.phone}</div>
                    <div className="flex items-center gap-2 text-xs text-muted-foreground"><Mail className="w-3.5 h-3.5" /><span className="truncate">{emp.email}</span></div>
                    <div className="flex items-center gap-2 text-xs text-muted-foreground"><MapPin className="w-3.5 h-3.5" />เริ่มงาน {formatThaiDate(emp.startDate)}</div>
                  </div>
                  <div className="flex gap-2 pt-1">
                    {isMobile ? (
                      <>
                        <button onClick={() => navigate(`/employees/${emp.id}`)} aria-label="ดูข้อมูล" title="ดูข้อมูล"
                          className="flex-1 py-2 rounded-xl flex items-center justify-center transition-colors border"
                          style={{ borderColor: "hsl(var(--primary))", color: "hsl(var(--primary))" }}><Eye className="w-4 h-4" /></button>
                        <button onClick={() => handleEdit(emp)} aria-label="แก้ไข" title="แก้ไข"
                          className="flex-1 py-2 rounded-xl flex items-center justify-center transition-all"
                          style={{ background: "linear-gradient(135deg, hsl(var(--primary)), hsl(31 100% 60%))", color: "hsl(var(--primary-foreground))" }}><Edit className="w-4 h-4" /></button>
                      </>
                    ) : (
                      <>
                        <button onClick={() => navigate(`/employees/${emp.id}`)}
                          className="flex-1 py-2 rounded-xl text-xs font-semibold transition-colors border"
                          style={{ borderColor: "hsl(var(--primary))", color: "hsl(var(--primary))" }}>ดูข้อมูล</button>
                        <button onClick={() => handleEdit(emp)}
                          className="flex-1 py-2 rounded-xl text-xs font-semibold transition-all"
                          style={{ background: "linear-gradient(135deg, hsl(var(--primary)), hsl(31 100% 60%))", color: "hsl(var(--primary-foreground))" }}>แก้ไข</button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Card view pagination */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <span>แสดง</span>
              <Select value={String(pageSize)} onValueChange={handlePageSizeChange}>
                <SelectTrigger className="w-[70px] h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PAGE_SIZE_OPTIONS.map((s) => (
                    <SelectItem key={s} value={String(s)}>{s}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <span>จาก {filtered.length} รายการ</span>
            </div>
            <div className="flex items-center gap-1">
              <button onClick={() => setCurrentPage((p) => Math.max(1, p - 1))} disabled={safePage <= 1}
                className="p-1.5 rounded-lg border text-muted-foreground hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed transition-colors">
                <ChevronLeft className="w-4 h-4" />
              </button>
              {getPageNumbers().map((pg, i) =>
                pg === "..." ? (
                  <span key={`e${i}`} className="px-2 text-muted-foreground text-sm">...</span>
                ) : (
                  <button key={pg} onClick={() => setCurrentPage(pg as number)}
                    className={`min-w-[32px] h-8 rounded-lg text-xs font-medium transition-colors ${
                      safePage === pg ? "text-primary-foreground" : "text-muted-foreground hover:bg-muted"
                    }`}
                    style={safePage === pg ? { background: "hsl(var(--primary))" } : undefined}>
                    {pg}
                  </button>
                )
              )}
              <button onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))} disabled={safePage >= totalPages}
                className="p-1.5 rounded-lg border text-muted-foreground hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed transition-colors">
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </>
      )}

      {/* Dialogs */}
      <EmployeeFormDialog open={formOpen} onOpenChange={setFormOpen} employee={editingEmployee} onSave={handleFormSave} />
      <DeleteEmployeeDialog open={deleteOpen} onOpenChange={setDeleteOpen}
        employeeName={deletingEmployee ? `${deletingEmployee.prefix}${deletingEmployee.firstName} ${deletingEmployee.lastName}` : ""}
        confirmText={deletingEmployee ? `${deletingEmployee.firstName} ${deletingEmployee.lastName}` : ""}
        onConfirm={handleDeleteConfirm}
        onMarkInactive={handleMarkInactive} />
      <ImportEmployeesDialog open={importOpen} onOpenChange={setImportOpen} />
      <ExportEmployeesDialog open={exportOpen} onOpenChange={setExportOpen} employees={filtered} />
    </div>
  );
};

export default Employees;
