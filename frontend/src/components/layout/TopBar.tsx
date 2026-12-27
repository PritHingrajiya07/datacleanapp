import {
  BarChart3,
  Download,
  FileSpreadsheet,
  HelpCircle,
  Info,
  Menu,
  Redo2,
  RotateCcw,
  Trash2,
  Undo2,
  Upload,
} from "lucide-react";
import { Link } from "react-router-dom";

import { Badge, Button, Select } from "@/components/ui/primitives";
import { ThemeSwitcher } from "@/components/ui/ThemeSwitcher";
import type { ThemeMode } from "@/hooks/useTheme";
import type { DatasetMeta } from "@/types/dataset";

interface TopBarProps {
  dataset: DatasetMeta | null;
  themeMode: ThemeMode;
  onChangeThemeMode: (mode: ThemeMode) => void;
  onOpenUpload: () => void;
  onSwitchSheet: (sheetName: string) => void;
  onUndo: () => void;
  onRedo: () => void;
  onReset: () => void;
  onOpenInfo: () => void;
  onOpenVisual?: () => void;
  onOpenExport: () => void;
  onDeleteData: () => void;
  onOpenMobileOps?: () => void;
  busy: boolean;
}

export function TopBar({
  dataset,
  themeMode,
  onChangeThemeMode,
  onOpenUpload,
  onSwitchSheet,
  onUndo,
  onRedo,
  onReset,
  onOpenInfo,
  onOpenVisual,
  onOpenExport,
  onDeleteData,
  onOpenMobileOps,
  busy,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-border bg-card/95 backdrop-blur">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          {dataset && onOpenMobileOps && (
            <Button
              variant="outline"
              size="icon"
              className="lg:hidden"
              aria-label="Open operations sidebar"
              onClick={onOpenMobileOps}
            >
              <Menu className="h-5 w-5" />
            </Button>
          )}
          <Link
            to="/"
            className="flex items-center gap-2.5 font-semibold text-foreground hover:opacity-85"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <FileSpreadsheet className="h-5 w-5" />
            </span>
            <span className="hidden sm:inline text-base">DataClean Studio</span>
          </Link>

          {dataset && (
            <div className="flex min-w-0 items-center gap-2.5 border-l border-border pl-3">
              <span
                className="max-w-[180px] truncate text-sm font-semibold sm:max-w-[260px]"
                title={dataset.filename}
              >
                {dataset.filename}
              </span>
              {dataset.file_format === "excel" && dataset.sheets.length > 1 && (
                <Select
                  aria-label="Select Excel worksheet"
                  className="h-9 min-w-[200px] w-auto max-w-[300px] text-sm"
                  value={dataset.sheet_name || dataset.sheets[0]}
                  onChange={(e) => onSwitchSheet(e.target.value)}
                  disabled={busy}
                >
                  {dataset.sheets.map((sheet) => (
                    <option key={sheet} value={sheet}>
                      Sheet: {sheet}
                    </option>
                  ))}
                </Select>
              )}
              <Badge variant="accent" className="hidden md:inline-flex px-2.5 py-1 text-xs">
                {dataset.row_count.toLocaleString()} rows &times; {dataset.col_count} cols
              </Badge>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {dataset ? (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={onUndo}
                disabled={busy || !dataset.can_undo}
                title="Undo (Ctrl+Z)"
                aria-label="Undo last step"
              >
                <Undo2 className="h-4 w-4" />
                <span className="hidden sm:inline">Undo</span>
                {dataset.undo_count > 0 && (
                  <span className="text-xs opacity-75">({dataset.undo_count})</span>
                )}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={onRedo}
                disabled={busy || !dataset.can_redo}
                title="Redo (Ctrl+Shift+Z)"
                aria-label="Redo step"
              >
                <Redo2 className="h-4 w-4" />
                <span className="hidden sm:inline">Redo</span>
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={onReset}
                disabled={busy || dataset.history.length === 0}
                title="Reset dataset to original upload"
                aria-label="Reset to original"
              >
                <RotateCcw className="h-4 w-4" />
                <span className="hidden md:inline">Reset</span>
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={onOpenInfo}
                disabled={busy}
                aria-label="Dataset summary info"
              >
                <Info className="h-4 w-4" />
                <span className="hidden md:inline">Info</span>
              </Button>
              <Button
                variant="outline"
                size="icon"
                onClick={onOpenUpload}
                disabled={busy}
                className="h-9 w-9"
                title="Upload another file"
                aria-label="Upload another file"
              >
                <Upload className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={onDeleteData}
                disabled={busy}
                className="h-9 w-9 text-destructive hover:bg-destructive/10 hover:text-destructive"
                title="Delete my data now"
                aria-label="Delete my data now"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={onOpenExport}
                disabled={busy}
                aria-label="Export cleaned dataset"
              >
                <Download className="h-4 w-4" />
                <span>Export</span>
              </Button>
              {onOpenVisual && (
                <Button
                  variant="outline"
                  size="sm"
                  onMouseEnter={() => {
                    void import("@/pages/VisualPage");
                  }}
                  onFocus={() => {
                    void import("@/pages/VisualPage");
                  }}
                  onClick={onOpenVisual}
                  disabled={busy}
                  className="border-primary/40 text-primary hover:bg-accent"
                  aria-label="Open Visual analytics dashboard"
                  title="Generate charts and KPIs from cleaned data"
                >
                  <BarChart3 className="h-4 w-4" />
                  <span>Visual</span>
                </Button>
              )}
            </>
          ) : (
            <Button variant="primary" size="sm" onClick={onOpenUpload}>
              <Upload className="h-4 w-4" />
              Upload File
            </Button>
          )}

          <Link
            to="/help"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-card text-foreground hover:bg-muted"
            aria-label="Help documentation"
            title="Operations Help & Examples"
          >
            <HelpCircle className="h-4 w-4" />
          </Link>

          <ThemeSwitcher themeMode={themeMode} onChange={onChangeThemeMode} compact />
        </div>
      </div>
    </header>
  );
}
