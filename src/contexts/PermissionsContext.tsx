import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { withRetry } from "@/lib/retry";
import { onTable } from "@/lib/realtimeBus";

// Types
export type SettingsModuleKey =
  | "settings_company" | "settings_affiliations" | "settings_locations" | "settings_roles"
  | "settings_admins" | "settings_shifts" | "settings_payroll" | "settings_modules"
  | "settings_leave_types" | "settings_company_holidays" | "settings_approval"
  | "settings_facescan" | "settings_display";

export type ModuleKey = "leave" | "ot" | "ot_management" | "attendance" | "check-in" | "employee" | "organization" | "shiftManagement" | "day_off" | "payroll" | "reports" | "settings" | "contracts" | "notifications" | SettingsModuleKey;
export type ActionKey = "view" | "add" | "edit" | "delete" | "approve";
export type Scope = "self" | "department" | "all";

export interface RolePermission {
  id: string;
  role_name: string;
  role_description: string;
  module: string;
  can_view: boolean;
  can_add: boolean;
  can_edit: boolean;
  can_delete: boolean;
  can_approve: boolean;
  scope: string;
  display_order?: number;
}

// Module ↔ route mapping
const moduleToRoutes: Record<string, string[]> = {
  leave: ["/leave"],
  ot: ["/overtime"],
  attendance: ["/attendance"],
  "check-in": ["/check-in"],
  employee: ["/employees"],
  organization: ["/organization"],
  shiftManagement: ["/shift-management"],
  ot_management: ["/overtime-management"],
  day_off: ["/day-off"],
  payroll: ["/payroll"],
  reports: ["/reports"],
  settings: ["/settings"],
  contracts: ["/contracts"],
  notifications: ["/notifications"],
};

const routeToModule: Record<string, string> = {};
Object.entries(moduleToRoutes).forEach(([mod, routes]) => {
  routes.forEach((r) => { routeToModule[r] = mod; });
});

// Always-accessible routes (no permission check needed)
const alwaysAccessible = ["/dashboard", "/notifications", "/profile"];

interface PermissionsContextType {
  permissions: RolePermission[];
  loading: boolean;
  /** true once the matrix has been fetched (or restored from cache) at least once */
  loaded: boolean;
  canAccessRoute: (role: string, path: string) => boolean;
  canAction: (role: string, module: string, action: ActionKey) => boolean;
  getScope: (role: string, module: string) => Scope;
  isSelfOnly: (role: string, path: string) => boolean;
  getModuleForRoute: (path: string) => string | undefined;
  refreshPermissions: () => Promise<void>;
  getRolePermissions: (role: string) => RolePermission[];
  getAllRoles: () => { name: string; description: string; displayOrder: number }[];
}

const PermissionsContext = createContext<PermissionsContextType | null>(null);

// The permission matrix is global (same for every user) and small, so cache it
// in localStorage: after a reload — including every Login as switch — the first
// render already has the real matrix instead of a deny-all loading window.
const PERMS_CACHE_KEY = "role_permissions_cache";

function loadPermissionsCache(): RolePermission[] {
  try {
    const raw = localStorage.getItem(PERMS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export const PermissionsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [permissions, setPermissions] = useState<RolePermission[]>(loadPermissionsCache);
  const [loading, setLoading] = useState(true);
  // `loaded` flips true only after a successful fetch. `loading` alone can't
  // distinguish "still fetching" from "fetch failed", and treating an empty
  // matrix as "allow everything" is exactly how an impersonated employee (or
  // anyone on a slow connection) briefly inherits admin access.
  const [loaded, setLoaded] = useState(() => loadPermissionsCache().length > 0);
  const { user } = useAuth();

  // A failed fetch used to be final: with no cached matrix (new device, private
  // window, cleared storage) every known module stayed denied until a realtime
  // event happened to fire. Retry with backoff until a fetch succeeds.
  const retryTimerRef = useRef<ReturnType<typeof setTimeout>>();
  const retryAttemptRef = useRef(0);

  const fetchPermissions = useCallback(async () => {
    try {
      // withRetry: a 504 timeout here would otherwise leave permissions empty
      // (and every known route denied) until a realtime event re-triggers fetch.
      const { data, error } = await withRetry(() =>
        supabase
          .from("role_permissions")
          .select("*")
          .order("display_order")
          .order("role_name")
      );
      if (error) throw error;
      const rows = (data as RolePermission[]) || [];
      setPermissions(rows);
      setLoaded(true);
      retryAttemptRef.current = 0;
      try { localStorage.setItem(PERMS_CACHE_KEY, JSON.stringify(rows)); } catch {}
    } catch (e) {
      console.error("Failed to load permissions:", e);
      // Always retry (capped delay): without a matrix the user is locked out, and
      // with a stale cache a refresh is still wanted. Stops once a fetch succeeds.
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
      const delay = Math.min(2000 * 2 ** retryAttemptRef.current, 30000);
      retryAttemptRef.current += 1;
      retryTimerRef.current = setTimeout(() => { void fetchPermissions(); }, delay);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPermissions();
    return () => {
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    };
  }, [fetchPermissions]);

  // Coming back online / returning to the tab while still without a matrix:
  // retry right away instead of waiting out the backoff.
  useEffect(() => {
    const retryNow = () => {
      if (loaded) return;
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
      void fetchPermissions();
    };
    const onVisible = () => { if (document.visibilityState === "visible") retryNow(); };
    window.addEventListener("online", retryNow);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("online", retryNow);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [loaded, fetchPermissions]);

  // Realtime: refresh permissions/roles instantly when admins or permissions change
  const debounceRef = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => {
    const debounced = () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => fetchPermissions(), 250);
    };
    const unsubs = [
      onTable("role_permissions", debounced),
      onTable("user_roles", debounced),
    ];
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      unsubs.forEach((u) => u());
    };
  }, [fetchPermissions]);

  const canAccessRoute = useCallback((role: string, path: string): boolean => {
    const normalized = "/" + path.split("/")[1];
    if (alwaysAccessible.includes(normalized)) return true;
    // Fail CLOSED while the matrix is loading or after a failed fetch: an empty
    // matrix must deny known modules, never allow them (previously this allowed
    // everything, so an impersonated employee kept admin access until the fetch
    // landed — or permanently if it failed).
    if (!loaded) return false;
    // Settings page: accessible if ANY settings sub-tab is viewable for this role
    if (normalized === "/settings") {
      const r = role.toLowerCase();
      return permissions.some(
        (p) => p.role_name === r && p.module.startsWith("settings_") && p.can_view
      );
    }
    const mod = routeToModule[normalized];
    if (!mod) return true; // unknown routes accessible by default
    const perm = permissions.find((p) => p.role_name === role.toLowerCase() && p.module === mod);
    if (!perm) return false; // no permission record for a known module = deny access
    return perm.can_view;
  }, [permissions, loaded]);


  const canAction = useCallback((role: string, module: string, action: ActionKey): boolean => {
    const perm = permissions.find((p) => p.role_name === role.toLowerCase() && p.module === module);
    if (!perm) return false;
    switch (action) {
      case "view": return perm.can_view;
      case "add": return perm.can_add;
      case "edit": return perm.can_edit;
      case "delete": return perm.can_delete;
      case "approve": return perm.can_approve;
      default: return false;
    }
  }, [permissions]);

  const getScope = useCallback((role: string, module: string): Scope => {
    const perm = permissions.find((p) => p.role_name === role.toLowerCase() && p.module === module);
    return (perm?.scope as Scope) || "self";
  }, [permissions]);

  const isSelfOnly = useCallback((role: string, path: string): boolean => {
    const r = role.toLowerCase();
    const normalized = "/" + path.split("/")[1];
    const mod = routeToModule[normalized];
    if (!mod) return false;
    // Scope comes from the permission matrix only — no hardcoded role names.
    return getScope(r, mod) === "self";
  }, [getScope]);

  const getModuleForRoute = useCallback((path: string): string | undefined => {
    const normalized = "/" + path.split("/")[1];
    return routeToModule[normalized];
  }, []);

  const getRolePermissions = useCallback((role: string): RolePermission[] => {
    return permissions.filter((p) => p.role_name === role.toLowerCase());
  }, [permissions]);

  const getAllRoles = useCallback((): { name: string; description: string; displayOrder: number }[] => {
    const seen = new Map<string, { description: string; displayOrder: number }>();
    permissions.forEach((p) => {
      if (!seen.has(p.role_name)) {
        seen.set(p.role_name, {
          description: p.role_description,
          displayOrder: p.display_order ?? Number.MAX_SAFE_INTEGER,
        });
      }
    });
    return Array.from(seen.entries())
      .map(([name, v]) => ({ name, description: v.description, displayOrder: v.displayOrder }))
      .sort((a, b) => (a.displayOrder - b.displayOrder) || a.name.localeCompare(b.name));
  }, [permissions]);

  return (
    <PermissionsContext.Provider value={{
      permissions,
      loading,
      loaded,
      canAccessRoute,
      canAction,
      getScope,
      isSelfOnly,
      getModuleForRoute,
      refreshPermissions: fetchPermissions,
      getRolePermissions,
      getAllRoles,
    }}>
      {children}
    </PermissionsContext.Provider>
  );
};

// A missing provider used to throw straight through the page (blank screen).
// That state only ever appears when the page boots from a half-reloaded module
// graph (dev hot reload), so instead of crashing we hand back an inert,
// fail-CLOSED context: every route/Action check denies, the layout still
// renders, and the console records what actually happened.
const inertPermissionsContext: PermissionsContextType = {
  permissions: [],
  loading: true,
  loaded: false,
  canAccessRoute: () => false,
  canAction: () => false,
  getScope: () => "self",
  isSelfOnly: () => true,
  getModuleForRoute: () => undefined,
  refreshPermissions: async () => {},
  getRolePermissions: () => [],
  getAllRoles: () => [],
};

export const usePermissions = () => {
  const ctx = useContext(PermissionsContext);
  if (!ctx) {
    console.warn("usePermissions: PermissionsProvider is missing from the tree — using inert fail-closed context");
    return inertPermissionsContext;
  }
  return ctx;
};
