import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";

// https://vitejs.dev/config/
export default defineConfig(() => ({
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  plugins: [react()],

  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
    dedupe: ["react", "react-dom", "react/jsx-runtime"],
  },
  optimizeDeps: {
    include: ["@tanstack/react-query"],
  },
  build: {
    rollupOptions: {
      output: {
        // Split heavy vendors into their own long-cacheable chunks so the
        // initial download stays small and repeat visits reuse the cache.
        manualChunks(id: string) {
          // Rollup parks its shared helpers (the dynamic-import preload helper and
          // the CommonJS interop helper) in whichever chunk it likes — here that
          // was vendor-pdf / vendor-charts, which made the entry statically import
          // ~850 KB of jsPDF + recharts on EVERY first visit (even /login). Pin
          // them to the always-needed react chunk instead.
          if (id.includes("vite/preload-helper") || id.includes("commonjsHelpers")) return "vendor-react";

          const m = id.match(/node_modules\/((?:@[^/]+\/)?[^/]+)\//);
          if (!m) return undefined;
          const pkg = m[1];
          if (["react", "react-dom", "react-router-dom", "react-router", "@remix-run/router", "scheduler", "clsx"].includes(pkg)) return "vendor-react";
          if (pkg.startsWith("@supabase/")) return "vendor-supabase";
          if (pkg.startsWith("@tanstack/")) return "vendor-query";
          if (["xlsx", "xlsx-js-style"].includes(pkg)) return "vendor-xlsx";
          if (["jspdf", "jspdf-autotable"].includes(pkg)) return "vendor-pdf";
          if (pkg === "recharts" || pkg.startsWith("d3-") || pkg === "victory-vendor" || pkg === "recharts-scale" || pkg === "react-smooth") return "vendor-charts";
          return undefined;
        },
      },
    },
  },
}));
