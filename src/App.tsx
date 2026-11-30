import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient } from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { queryPersister, QUERY_CACHE_MAX_AGE, QUERY_CACHE_VERSION } from "@/lib/queryPersist";
import { lazy, Suspense, useEffect, useState } from "react";
import { BrowserRouter, Routes, Route, Navigate, useSearchParams } from "react-router-dom";
import { EmployeeProvider } from "@/contexts/EmployeeContext";
import { BrandingProvider } from "@/contexts/BrandingContext";
import { PendingCountsProvider } from "@/contexts/PendingCountsContext";
import { TimeEditProvider } from "@/contexts/TimeEditContext";
import { ContractProvider } from "@/contexts/ContractContext";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { useModuleSettings } from "@/hooks/useModuleSettings";
import { ImpersonationProvider } from "@/contexts/ImpersonationContext";
import { PermissionsProvider } from "@/contexts/PermissionsContext";
import { OrgProvider } from "@/contexts/OrgContext";
import MainLayout from "@/components/layout/MainLayout";
import Login from "@/pages/Login";
// Every page is code-split and loaded on demand: the first paint only downloads
// the shell + Login, and heavy pages (Reports/xlsx, Payroll/jspdf, Dashboard/
// recharts) arrive as separate chunks only when the user opens them.
const Dashboard = lazy(() => import("@/pages/Dashboard"));
const Employees = lazy(() => import("@/pages/Employees"));
const EmployeeProfile = lazy(() => import("@/pages/EmployeeProfile"));
const Organization = lazy(() => import("@/pages/Organization"));
const Attendance = lazy(() => import("@/pages/Attendance"));
const Leave = lazy(() => import("@/pages/Leave"));
const Reports = lazy(() => import("@/pages/Reports"));
const Notifications = lazy(() => import("@/pages/Notifications"));
const Settings = lazy(() => import("@/pages/Settings"));
const Profile = lazy(() => import("@/pages/Profile"));
const OvertimeRequest = lazy(() => import("@/pages/OvertimeRequest"));
const CheckIn = lazy(() => import("@/pages/CheckIn"));
const ShiftManagement = lazy(() => import("@/pages/ShiftManagement"));
const OvertimeManagement = lazy(() => import("@/pages/OvertimeManagement"));
const Payroll = lazy(() => import("@/pages/Payroll"));
const MyPayslips = lazy(() => import("@/pages/MyPayslips"));
const Contracts = lazy(() => import("@/pages/Contracts"));
const ContractDetail = lazy(() => import("@/pages/ContractDetail"));
const DayOff = lazy(() => import("@/pages/DayOff"));
const NotFound = lazy(() => import("@/pages/NotFound"));

const PageLoader = (
  <div className="min-h-[40vh] flex items-center justify-center">
    <div className="w-8 h-8 border-3 border-primary border-t-transparent rounded-full animate-spin" />
  </div>
);

// Wrap each lazy page in its own Suspense so a loading page never unmounts
// the sidebar/topbar around it — without this the whole screen flashed white
// on every navigation to a not-yet-loaded page.
const P = (el: React.ReactNode) => <Suspense fallback={PageLoader}>{el}</Suspense>;
import { applyStartupDisplaySettings } from "@/components/settings/DisplaySettings";

// Apply saved display settings on load (personal preferences take precedence)
applyStartupDisplaySettings();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000, // a revisit inside 30s shows cache with no request at all; after that: instant cache + silent background refetch
      gcTime: QUERY_CACHE_MAX_AGE, // must be >= the persisted snapshot's maxAge so restored queries aren't garbage-collected on the spot
      refetchOnWindowFocus: false,
      refetchOnReconnect: true,
      // Supabase intermittently answers 504 "upstream request timeout" under burst
      // load (many pages fire several queries on mount). Retry with backoff before
      // surfacing an error — this is what turned into "โหลดข้อมูลไม่สำเร็จ" toasts.
      retry: 3,
      retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 8000),
    },
  },
});

// Auth guard component
const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-3 border-primary border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-muted-foreground">กำลังโหลด...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
};

// Redirect based on auth state
const AuthRedirect = () => {
  const { user, loading } = useAuth();
  // Mobile users default to the check-in page — but only when the check-in
  // module is actually enabled. Wait for the settings to load before deciding
  // so we never bounce a mobile user into a disabled /check-in page.
  const { modules: moduleSettings, loading: modulesLoading } = useModuleSettings();
  // Don't wait for the module settings to learn the visitor isn't signed in —
  // that left logged-out users on a blank page for as long as the settings
  // request took (and indefinitely if it hung).
  const [modulesWaitExpired, setModulesWaitExpired] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setModulesWaitExpired(true), 3000);
    return () => clearTimeout(t);
  }, []);
  if (!loading && !user) return <Navigate to="/login" replace />;
  if (loading || (modulesLoading && !modulesWaitExpired)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="w-8 h-8 border-3 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }
  const isMobile = window.innerWidth < 1024;
  const checkInEnabled = moduleSettings['check-in'] !== false;
  return <Navigate to={isMobile && checkInEnabled ? "/check-in" : "/dashboard"} replace />;
};

// Redirect away from login if already authenticated. Honor ?next= (same-origin path).
const LoginRoute = () => {
  const { user, loading } = useAuth();
  const [params] = useSearchParams();
  if (loading) return null;
  if (user) {
    const raw = params.get("next");
    const safe = raw && raw.startsWith("/") && !raw.startsWith("//") ? raw : "/dashboard";
    return <Navigate to={safe} replace />;
  }
  return <Login />;
};

const AppRoutes = () => (
  <Routes>
    <Route path="/" element={<AuthRedirect />} />
    <Route path="/login" element={<LoginRoute />} />

    <Route element={
      <ProtectedRoute>
        <PermissionsProvider>
          <OrgProvider>
            <EmployeeProvider>
              <PendingCountsProvider>
                <ContractProvider>
                  <TimeEditProvider>
                    <MainLayout /> {/* layout */}
                  </TimeEditProvider>
                </ContractProvider>
              </PendingCountsProvider>
            </EmployeeProvider>
          </OrgProvider>
        </PermissionsProvider>
      </ProtectedRoute>
    }>
      <Route path="/dashboard" element={P(<Dashboard />)} />
      <Route path="/employees" element={P(<Employees />)} />
      <Route path="/employees/:id" element={P(<EmployeeProfile />)} />
      <Route path="/organization" element={P(<Organization />)} />
      <Route path="/contracts" element={P(<Contracts />)} />
      <Route path="/contracts/:id" element={P(<ContractDetail />)} />
      <Route path="/attendance" element={P(<Attendance />)} />
      <Route path="/leave" element={P(<Leave />)} />
      <Route path="/overtime" element={P(<OvertimeRequest />)} />
      <Route path="/check-in" element={P(<CheckIn />)} />
      <Route path="/shift-management" element={P(<ShiftManagement />)} />
      <Route path="/overtime-management" element={P(<OvertimeManagement />)} />
      <Route path="/payroll" element={P(<Payroll />)} />
      <Route path="/my-payslips" element={P(<MyPayslips />)} />
      <Route path="/day-off" element={P(<DayOff />)} />
      <Route path="/reports" element={P(<Reports />)} />
      <Route path="/notifications" element={P(<Notifications />)} />
      <Route path="/settings" element={P(<Settings />)} />
      <Route path="/profile" element={P(<Profile />)} />
    </Route>
    <Route path="*" element={P(<NotFound />)} />
  </Routes>
);

// Prefetch the most-visited pages once the browser is idle, so switching to
// them later is instant (chunk already downloaded, no spinner at all).
const prefetchPages = () => {
  const load = () => {
    import("@/pages/Dashboard");
    import("@/pages/Notifications");
    import("@/pages/CheckIn");
  };
  if ("requestIdleCallback" in window) {
    (window as Window).requestIdleCallback(load, { timeout: 4000 });
  } else {
    setTimeout(load, 2000);
  }
};
prefetchPages();

const App = () => (
  // Restores page data from localStorage on boot (so F5 doesn't reload everything)
  // and keeps the snapshot updated while the app runs.
  <PersistQueryClientProvider
    client={queryClient}
    persistOptions={{ persister: queryPersister, maxAge: QUERY_CACHE_MAX_AGE, buster: QUERY_CACHE_VERSION }}
  >
    <TooltipProvider delayDuration={300} skipDelayDuration={0}>
      <Toaster />
      <Sonner />
      <BrandingProvider>
        <AuthProvider>
          <BrowserRouter>
            <ImpersonationProvider>
              <AppRoutes />
            </ImpersonationProvider>
          </BrowserRouter>
        </AuthProvider>
      </BrandingProvider>
    </TooltipProvider>
  </PersistQueryClientProvider>
);

export default App;
