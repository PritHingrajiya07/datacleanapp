import * as React from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";

import { ToastProvider } from "@/components/ui/ToastProvider";
import { useTheme } from "@/hooks/useTheme";

// Each page is loaded only when it is opened, so the charts library is not downloaded
// until the Visual page is used and the first page appears faster.
const LandingPage = React.lazy(() => import("@/pages/LandingPage").then((m) => ({ default: m.LandingPage })));
const WorkspacePage = React.lazy(() => import("@/pages/WorkspacePage").then((m) => ({ default: m.WorkspacePage })));
const VisualPage = React.lazy(() => import("@/pages/VisualPage").then((m) => ({ default: m.VisualPage })));
const HelpPage = React.lazy(() => import("@/pages/HelpPage").then((m) => ({ default: m.HelpPage })));

function PageLoading() {
  return (
    <div className="min-h-screen bg-background text-foreground" role="status" aria-label="Loading page">
      <div className="border-b border-border bg-card/95 px-6 py-3">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4">
          <div className="h-9 w-52 animate-pulse rounded-lg bg-muted" />
          <div className="flex items-center gap-2">
            <div className="h-9 w-24 animate-pulse rounded-lg bg-muted" />
            <div className="h-9 w-28 animate-pulse rounded-lg bg-muted" />
          </div>
        </div>
      </div>
      <div className="mx-auto max-w-7xl space-y-6 px-6 py-8">
        <div className="h-24 animate-pulse rounded-xl bg-muted" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-28 animate-pulse rounded-xl bg-muted" />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="h-80 animate-pulse rounded-xl bg-muted" />
          <div className="h-80 animate-pulse rounded-xl bg-muted" />
        </div>
      </div>
    </div>
  );
}

export function App() {
  const { themeMode, setThemeMode } = useTheme();

  React.useEffect(() => {
    const handlePageHide = (e: PageTransitionEvent) => {
      if (!e.persisted && typeof navigator !== "undefined" && "sendBeacon" in navigator) {
        navigator.sendBeacon("/api/sessions/current/close");
      }
    };
    window.addEventListener("pagehide", handlePageHide);
    return () => window.removeEventListener("pagehide", handlePageHide);
  }, []);

  return (
    <ToastProvider>
      <BrowserRouter>
        <React.Suspense fallback={<PageLoading />}>
        <Routes>
          <Route
            path="/"
            element={<LandingPage themeMode={themeMode} onChangeThemeMode={setThemeMode} />}
          />
          <Route
            path="/workspace"
            element={<WorkspacePage themeMode={themeMode} onChangeThemeMode={setThemeMode} />}
          />
          <Route
            path="/visual"
            element={<VisualPage themeMode={themeMode} onChangeThemeMode={setThemeMode} />}
          />
          <Route
            path="/help"
            element={<HelpPage themeMode={themeMode} onChangeThemeMode={setThemeMode} />}
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </React.Suspense>
      </BrowserRouter>
    </ToastProvider>
  );
}
