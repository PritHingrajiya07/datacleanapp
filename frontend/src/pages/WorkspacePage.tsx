import { SlidersHorizontal, Sparkles, Upload, X } from "lucide-react";
import * as React from "react";
import { useNavigate } from "react-router-dom";

import {
  applyOperation,
  quickCleanAllSheets,
  deleteCurrentSession,
  fetchDatasetMeta,
  fetchDatasetRows,
  loadSampleDataset,
  previewOperation,
  redoOperation,
  resetDataset,
  switchExcelSheet,
  undoOperation,
} from "@/api/client";
import { HistoryDrawer } from "@/components/layout/HistoryDrawer";
import { OperationsSidebar } from "@/components/layout/OperationsSidebar";
import { TopBar } from "@/components/layout/TopBar";
import { Button, Card } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/ToastProvider";
import { ConfirmDialog } from "@/components/workspace/ConfirmDialog";
import { DatasetInfoModal } from "@/components/workspace/DatasetInfoModal";
import { DataTable } from "@/components/workspace/DataTable";
import { ExportModal } from "@/components/workspace/ExportModal";
import { GuidedTour } from "@/components/workspace/GuidedTour";
import { OperationPanel } from "@/components/workspace/OperationPanel";
import { TableToolbar } from "@/components/workspace/TableToolbar";
import { UploadModal } from "@/components/workspace/UploadModal";
import { OPERATIONS_CATALOG, type OperationMeta } from "@/data/operationsCatalog";
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import type { ThemeMode } from "@/hooks/useTheme";
import type { DataRow, DatasetMeta, PreviewDiffResponse } from "@/types/dataset";

interface WorkspacePageProps {
  themeMode: ThemeMode;
  onChangeThemeMode: (mode: ThemeMode) => void;
}

export function WorkspacePage({ themeMode, onChangeThemeMode }: WorkspacePageProps) {
  const navigate = useNavigate();
  const { pushToast } = useToast();

  const [dataset, setDataset] = React.useState<DatasetMeta | null>(null);
  const [initialLoading, setInitialLoading] = React.useState(true);
  const [rows, setRows] = React.useState<DataRow[]>([]);
  const [rowsLoading, setRowsLoading] = React.useState(false);

  const [rowPosition, setRowPosition] = React.useState<"top" | "bottom">("top");
  const [page, setPage] = React.useState(1);
  const [totalPages, setTotalPages] = React.useState(1);
  const [rowLimit, setRowLimit] = React.useState(50);
  const [filteredRows, setFilteredRows] = React.useState(0);
  const [sortBy, setSortBy] = React.useState<string | null>(null);
  const [sortDir, setSortDir] = React.useState<"asc" | "desc">("asc");
  const [search, setSearch] = React.useState("");
  const [columnFilters, setColumnFilters] = React.useState<Record<string, string[]>>({});

  // Resizable 3-panel desktop widths with fixed minimums
  const MIN_LEFT_WIDTH = 220;
  const MAX_LEFT_WIDTH = 520;
  const MIN_CENTER_WIDTH = 340;
  const MIN_RIGHT_WIDTH = 260;
  const MAX_RIGHT_WIDTH = 580;

  const [leftWidth, setLeftWidth] = React.useState<number>(() => {
    const saved = Number(localStorage.getItem("dataclean_left_width"));
    return Number.isFinite(saved) && saved >= 220 && saved <= 520 ? saved : 280;
  });
  const [rightWidth, setRightWidth] = React.useState<number>(() => {
    const saved = Number(localStorage.getItem("dataclean_right_width"));
    return Number.isFinite(saved) && saved >= 260 && saved <= 580 ? saved : 360;
  });
  const [draggingSide, setDraggingSide] = React.useState<"left" | "right" | null>(null);
  const workspaceRef = React.useRef<HTMLDivElement | null>(null);

  const [selectedOp, setSelectedOp] = React.useState<OperationMeta>(OPERATIONS_CATALOG[1]); // Trim Whitespace
  const [previewDiff, setPreviewDiff] = React.useState<PreviewDiffResponse | null>(null);
  const [applyVersion, setApplyVersion] = React.useState(0);
  const [busy, setBusy] = React.useState(false);

  const [uploadOpen, setUploadOpen] = React.useState(false);
  const [infoOpen, setInfoOpen] = React.useState(false);
  const [exportOpen, setExportOpen] = React.useState(false);
  const [mobileOpsOpen, setMobileOpsOpen] = React.useState(false);
  const [mobileSettingsOpen, setMobileSettingsOpen] = React.useState(false);

  const [confirmState, setConfirmState] = React.useState<{
    open: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
  }>({ open: false, title: "", message: "", onConfirm: () => {} });

  const searchOpsInputRef = React.useRef<HTMLInputElement>(null);

  const loadRows = React.useCallback(
    async (
      targetPage = page,
      targetLimit = rowLimit,
      targetPosition = rowPosition,
      targetSortBy = sortBy,
      targetSortDir = sortDir,
      targetSearch = search,
      targetColumnFilters = columnFilters,
    ) => {
      setRowsLoading(true);
      try {
        const res = await fetchDatasetRows({
          page: targetPage,
          pageSize: targetLimit,
          position: targetPosition,
          sortBy: targetSortBy,
          sortDir: targetSortDir,
          search: targetSearch,
          columnFilters: targetColumnFilters,
        });
        setRows(res.rows);
        setTotalPages(res.total_pages);
        setFilteredRows(res.filtered_rows);
      } catch (err) {
        pushToast("error", err instanceof Error ? err.message : "Failed to load rows.");
      } finally {
        setRowsLoading(false);
      }
    },
    [page, rowLimit, rowPosition, sortBy, sortDir, search, columnFilters, pushToast],
  );

  // Resume active cookie session if present
  React.useEffect(() => {
    fetchDatasetMeta()
      .then((meta) => {
        setDataset(meta);
        return loadRows(1, rowLimit, rowPosition, null, "asc", "", {});
      })
      .catch(() => {
        setDataset(null);
      })
      .finally(() => setInitialLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-fetch rows when page, Top/Bottom, limit, sort, global search, or per-column filters change
  React.useEffect(() => {
    if (!dataset) return;
    const timer = window.setTimeout(() => {
      void loadRows(page, rowLimit, rowPosition, sortBy, sortDir, search, columnFilters);
    }, 150);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, rowLimit, rowPosition, sortBy, sortDir, search, columnFilters]);

  React.useEffect(() => {
    localStorage.setItem("dataclean_left_width", String(leftWidth));
  }, [leftWidth]);

  React.useEffect(() => {
    localStorage.setItem("dataclean_right_width", String(rightWidth));
  }, [rightWidth]);

  // Keep sidebars within the available viewport width so the workspace never overflows horizontally
  React.useEffect(() => {
    const clampPanels = () => {
      const containerW = workspaceRef.current?.clientWidth ?? window.innerWidth;
      if (containerW < 1024) return;
      const handleAllowance = 12;
      const maxSideTotal = Math.max(
        MIN_LEFT_WIDTH + MIN_RIGHT_WIDTH,
        containerW - MIN_CENTER_WIDTH - handleAllowance,
      );
      if (leftWidth + rightWidth > maxSideTotal) {
        const nextRight = Math.max(MIN_RIGHT_WIDTH, Math.min(rightWidth, maxSideTotal - leftWidth));
        const nextLeft = Math.max(MIN_LEFT_WIDTH, Math.min(leftWidth, maxSideTotal - nextRight));
        if (nextRight !== rightWidth) setRightWidth(Math.round(nextRight));
        if (nextLeft !== leftWidth) setLeftWidth(Math.round(nextLeft));
      }
    };
    clampPanels();
    window.addEventListener("resize", clampPanels);
    return () => window.removeEventListener("resize", clampPanels);
  }, [leftWidth, rightWidth, dataset]);

  const startResize = (side: "left" | "right", clientX: number) => {
    const startX = clientX;
    const startLeft = leftWidth;
    const startRight = rightWidth;
    setDraggingSide(side);

    const onMove = (evt: PointerEvent) => {
      const containerW = workspaceRef.current?.clientWidth ?? window.innerWidth;
      const delta = evt.clientX - startX;
      if (side === "left") {
        const maxLeft = Math.max(
          MIN_LEFT_WIDTH,
          Math.min(MAX_LEFT_WIDTH, containerW - startRight - MIN_CENTER_WIDTH),
        );
        setLeftWidth(Math.round(Math.max(MIN_LEFT_WIDTH, Math.min(maxLeft, startLeft + delta))));
      } else {
        const maxRight = Math.max(
          MIN_RIGHT_WIDTH,
          Math.min(MAX_RIGHT_WIDTH, containerW - startLeft - MIN_CENTER_WIDTH),
        );
        setRightWidth(Math.round(Math.max(MIN_RIGHT_WIDTH, Math.min(maxRight, startRight - delta))));
      }
    };

    const onUp = () => {
      setDraggingSide(null);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const handleSessionLoaded = (meta: DatasetMeta) => {
    setDataset(meta);
    setPreviewDiff(null);
    setRowPosition("top");
    setPage(1);
    setSortBy(null);
    setSortDir("asc");
    setSearch("");
    setColumnFilters({});
    void loadRows(1, rowLimit, "top", null, "asc", "", {});
    pushToast("success", `Loaded '${meta.filename}' (${meta.row_count.toLocaleString()} rows).`);
  };

  const handleSort = (col: string) => {
    setPreviewDiff(null);
    setRowPosition("top");
    setPage(1);
    if (sortBy === col) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(col);
      setSortDir("asc");
    }
  };

  const handleColumnFilterChange = React.useCallback((colName: string, vals: string[]) => {
    setPreviewDiff(null);
    setRowPosition("top");
    setPage(1);
    setColumnFilters((prev) => {
      const next = { ...prev };
      if (vals.length === 0) {
        delete next[colName];
      } else {
        next[colName] = vals;
      }
      return next;
    });
  }, []);

  const handleUndo = React.useCallback(async () => {
    if (!dataset?.can_undo || busy) return;
    setBusy(true);
    setPreviewDiff(null);
    try {
      const updated = await undoOperation();
      setDataset(updated);
      const validCols = new Set(updated.columns.map((c) => c.name));
      const nextSortBy = sortBy && validCols.has(sortBy) ? sortBy : null;
      const nextFilters = Object.fromEntries(
        Object.entries(columnFilters).filter(([k]) => validCols.has(k)),
      );
      if (nextSortBy !== sortBy) setSortBy(nextSortBy);
      if (Object.keys(nextFilters).length !== Object.keys(columnFilters).length) {
        setColumnFilters(nextFilters);
      }
      setPage(1);
      await loadRows(1, rowLimit, rowPosition, nextSortBy, sortDir, search, nextFilters);
      pushToast("info", "Reverted last step.");
    } catch (err) {
      pushToast("error", err instanceof Error ? err.message : "Could not undo.");
    } finally {
      setBusy(false);
    }
  }, [dataset, busy, loadRows, rowLimit, rowPosition, sortBy, sortDir, search, columnFilters, pushToast]);

  const handleRedo = React.useCallback(async () => {
    if (!dataset?.can_redo || busy) return;
    setBusy(true);
    setPreviewDiff(null);
    try {
      const updated = await redoOperation();
      setDataset(updated);
      const validCols = new Set(updated.columns.map((c) => c.name));
      const nextSortBy = sortBy && validCols.has(sortBy) ? sortBy : null;
      const nextFilters = Object.fromEntries(
        Object.entries(columnFilters).filter(([k]) => validCols.has(k)),
      );
      if (nextSortBy !== sortBy) setSortBy(nextSortBy);
      if (Object.keys(nextFilters).length !== Object.keys(columnFilters).length) {
        setColumnFilters(nextFilters);
      }
      setPage(1);
      await loadRows(1, rowLimit, rowPosition, nextSortBy, sortDir, search, nextFilters);
      pushToast("info", "Re-applied step.");
    } catch (err) {
      pushToast("error", err instanceof Error ? err.message : "Could not redo.");
    } finally {
      setBusy(false);
    }
  }, [dataset, busy, loadRows, rowLimit, rowPosition, sortBy, sortDir, search, columnFilters, pushToast]);

  const handleReset = () => {
    setConfirmState({
      open: true,
      title: "Reset dataset to original?",
      message: "This will revert all applied cleaning steps back to your originally uploaded file.",
      onConfirm: async () => {
        setBusy(true);
        setPreviewDiff(null);
        try {
          const updated = await resetDataset();
          setDataset(updated);
          setSortBy(null);
          setSearch("");
          setColumnFilters({});
          setRowPosition("top");
          setPage(1);
          await loadRows(1, rowLimit, "top", null, "asc", "", {});
          pushToast("info", "Dataset reset to original upload.");
        } catch (err) {
          pushToast("error", err instanceof Error ? err.message : "Failed to reset dataset.");
        } finally {
          setBusy(false);
        }
      },
    });
  };

  const handleSwitchSheet = async (sheetName: string) => {
    setBusy(true);
    setPreviewDiff(null);
    try {
      const updated = await switchExcelSheet(sheetName);
      setDataset(updated);
      setApplyVersion((v) => v + 1);
      setSortBy(null);
      setSearch("");
      setColumnFilters({});
      setRowPosition("top");
      setPage(1);
      await loadRows(1, rowLimit, "top", null, "asc", "", {});
      pushToast("info", `Switched to sheet '${sheetName}'.`);
    } catch (err) {
      pushToast("error", err instanceof Error ? err.message : "Failed to switch sheet.");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteData = () => {
    setConfirmState({
      open: true,
      title: "Delete my data now?",
      message:
        "This immediately deletes your uploaded file and all session data from the server.",
      onConfirm: async () => {
        setBusy(true);
        try {
          const res = await deleteCurrentSession();
          setDataset(null);
          setRows([]);
          setPreviewDiff(null);
          pushToast("success", res.message);
        } catch (err) {
          pushToast("error", err instanceof Error ? err.message : "Failed to delete session.");
        } finally {
          setBusy(false);
        }
      },
    });
  };

  const handlePreviewOperation = async (cols: string[], params: Record<string, unknown>) => {
    setBusy(true);
    try {
      const diff = await previewOperation({
        operation: selectedOp.id,
        columns: cols,
        params,
        page,
        pageSize: rowLimit,
        position: rowPosition,
        sortBy,
        sortDir,
        search,
        columnFilters,
      });
      setPreviewDiff(diff);
    } catch (err) {
      pushToast("error", err instanceof Error ? err.message : "Preview failed.");
    } finally {
      setBusy(false);
    }
  };

  const commitOperation = async (opId: string, cols: string[], params: Record<string, unknown>) => {
    setBusy(true);
    try {
      const res = await applyOperation({ operation: opId, columns: cols, params });
      setDataset(res.dataset);
      setApplyVersion((v) => v + 1);
      setPreviewDiff(null);
      // Keep the current sort and column filters unless the operation removed/renamed those columns.
      const validCols = new Set(res.dataset.columns.map((c) => c.name));
      const nextSortBy = sortBy && validCols.has(sortBy) ? sortBy : null;
      const nextFilters = Object.fromEntries(
        Object.entries(columnFilters).filter(([k]) => validCols.has(k)),
      );
      if (nextSortBy !== sortBy) setSortBy(nextSortBy);
      if (Object.keys(nextFilters).length !== Object.keys(columnFilters).length) {
        setColumnFilters(nextFilters);
      }
      setPage(1);
      await loadRows(1, rowLimit, rowPosition, nextSortBy, sortDir, search, nextFilters);
      pushToast("success", res.summary.split(" | ").join("\n"));
      setMobileSettingsOpen(false);
    } catch (err) {
      pushToast("error", err instanceof Error ? err.message : "Operation failed.");
    } finally {
      setBusy(false);
    }
  };

  /** Quick Clean every sheet of the workbook after a confirmation. */
  const handleQuickCleanAllSheets = (autoFix: boolean) => {
    if (!dataset) return;
    const count = dataset.sheets.length;
    setConfirmState({
      open: true,
      title: `Quick Clean all ${count} sheets?`,
      message:
        `Runs Quick Clean on every sheet: removes empty rows, empty columns and duplicate rows, cleans headers and trims spaces${
          autoFix ? ", and fixes data types" : ""
        }. Each sheet gets its own Undo step (open the sheet, then click Undo). The Excel download then contains all cleaned sheets.`,
      onConfirm: async () => {
        setBusy(true);
        try {
          const res = await quickCleanAllSheets(autoFix);
          setDataset(res.dataset);
          setApplyVersion((v) => v + 1);
          setPreviewDiff(null);
          setSortBy(null);
          setColumnFilters({});
          setPage(1);
          await loadRows(1, rowLimit, rowPosition, null, sortDir, search, {});
          pushToast("success", res.summary.split(" | ").join("\n"));
          setMobileSettingsOpen(false);
        } catch (err) {
          pushToast("error", err instanceof Error ? err.message : "Quick Clean failed.");
        } finally {
          setBusy(false);
        }
      },
    });
  };

  const handleApplyOperation = async (cols: string[], params: Record<string, unknown>) => {
    // Check via dry-run if confirmation is required before deleting rows or columns
    setBusy(true);
    try {
      const check = await previewOperation({
        operation: selectedOp.id,
        columns: cols,
        params,
        page,
        pageSize: rowLimit,
        position: rowPosition,
        sortBy,
        sortDir,
        search,
        columnFilters,
      });
      setBusy(false);

      if (check.requires_confirmation && check.confirmation_message) {
        setConfirmState({
          open: true,
          title: `Confirm ${selectedOp.name}`,
          message: check.confirmation_message,
          onConfirm: () => {
            void commitOperation(selectedOp.id, cols, params);
          },
        });
        return;
      }
      await commitOperation(selectedOp.id, cols, params);
    } catch (err) {
      setBusy(false);
      pushToast("error", err instanceof Error ? err.message : "Operation failed.");
    }
  };

  useKeyboardShortcuts({
    onUndo: () => void handleUndo(),
    onRedo: () => void handleRedo(),
    onSearchOps: () => {
      if (window.innerWidth < 1024) {
        setMobileOpsOpen(true);
      }
      window.setTimeout(() => searchOpsInputRef.current?.focus(), 50);
    },
  });

  const displayedRows = previewDiff ? previewDiff.preview_rows : rows;
  const displayedCols = previewDiff ? previewDiff.preview_columns : dataset?.columns ?? [];

  return (
    <div className="flex h-screen w-full flex-col overflow-hidden overscroll-none bg-background text-foreground">
      <TopBar
        dataset={dataset}
        themeMode={themeMode}
        onChangeThemeMode={onChangeThemeMode}
        onOpenUpload={() => setUploadOpen(true)}
        onSwitchSheet={(s) => void handleSwitchSheet(s)}
        onUndo={() => void handleUndo()}
        onRedo={() => void handleRedo()}
        onReset={handleReset}
        onOpenInfo={() => setInfoOpen(true)}
        onOpenVisual={() => navigate("/visual")}
        onOpenExport={() => setExportOpen(true)}
        onDeleteData={handleDeleteData}
        onOpenMobileOps={() => setMobileOpsOpen(true)}
        busy={busy}
      />

      {initialLoading ? (
        <div className="flex-1 p-6 space-y-3">
          <div className="h-10 w-64 animate-pulse rounded-lg bg-muted" />
          <div className="h-[60vh] w-full animate-pulse rounded-xl bg-muted" />
        </div>
      ) : !dataset ? (
        <main className="flex flex-1 items-center justify-center p-6">
          <Card className="max-w-md p-8 text-center space-y-4">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-accent text-primary">
              <Upload className="h-7 w-7" />
            </div>
            <h1 className="text-xl font-bold">No dataset loaded</h1>
            <p className="text-sm text-muted-foreground">
              Upload an Excel (.xlsx, .xlsm, .xls, .xlsb) or CSV (.csv) file, or load a sample dataset to start cleaning.
            </p>
            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <Button onClick={() => setUploadOpen(true)}>
                <Upload className="h-4 w-4" />
                Upload File
              </Button>
              <Button
                variant="outline"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    const meta = await loadSampleDataset("demo_data");
                    handleSessionLoaded(meta);
                  } catch (err) {
                    pushToast("error", err instanceof Error ? err.message : "Failed to load sample.");
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <Sparkles className="h-4 w-4 text-primary" />
                Try Demo Data
              </Button>
            </div>
          </Card>
        </main>
      ) : (
        <div ref={workspaceRef} className="relative flex min-w-0 flex-1 overflow-hidden">
          {/* Desktop Left Sidebar (resizable with min-width) */}
          <div
            className="hidden h-full shrink-0 lg:block"
            style={{ width: `${leftWidth}px`, minWidth: `${MIN_LEFT_WIDTH}px` }}
          >
            <OperationsSidebar
              selectedOpId={selectedOp.id}
              onSelectOp={(op) => {
                setSelectedOp(op);
                setPreviewDiff(null);
              }}
              searchInputRef={searchOpsInputRef}
              onQuickCleanClick={() => setPreviewDiff(null)}
            />
          </div>

          {/* Left <-> Center Resize Handle */}
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize operations sidebar"
            aria-valuenow={leftWidth}
            aria-valuemin={MIN_LEFT_WIDTH}
            aria-valuemax={MAX_LEFT_WIDTH}
            tabIndex={0}
            onPointerDown={(e) => {
              e.preventDefault();
              startResize("left", e.clientX);
            }}
            onKeyDown={(e) => {
              const containerW = workspaceRef.current?.clientWidth ?? window.innerWidth;
              const maxLeft = Math.min(MAX_LEFT_WIDTH, containerW - rightWidth - MIN_CENTER_WIDTH);
              if (e.key === "ArrowRight") setLeftWidth((w) => Math.min(maxLeft, w + 16));
              if (e.key === "ArrowLeft") setLeftWidth((w) => Math.max(MIN_LEFT_WIDTH, w - 16));
            }}
            className={`hidden lg:flex w-1.5 shrink-0 cursor-col-resize items-center justify-center transition-colors select-none hover:bg-primary/35 ${
              draggingSide === "left" ? "bg-primary/50" : "bg-transparent"
            }`}
            title="Drag to resize Operations sidebar"
          >
            <div className="h-10 w-0.5 rounded-full bg-border" />
          </div>

          {/* Center Table + History (fixed minimum width) */}
          <main
            className="flex min-w-0 flex-1 flex-col overflow-hidden"
            style={{ minWidth: `${MIN_CENTER_WIDTH}px` }}
          >
            {/* Mobile action bar */}
            <div className="flex items-center justify-between gap-2 border-b border-border bg-muted/40 px-3 py-2 lg:hidden">
              <Button variant="outline" size="sm" onClick={() => setMobileOpsOpen(true)}>
                Operations ({selectedOp.name})
              </Button>
              <Button variant="primary" size="sm" onClick={() => setMobileSettingsOpen(true)}>
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Configure &amp; Apply
              </Button>
            </div>

            <TableToolbar
              search={search}
              onSearchChange={(val) => {
                setPreviewDiff(null);
                setSearch(val);
                setRowPosition("top");
                setPage(1);
              }}
              rowPosition={rowPosition}
              onRowPositionChange={(pos) => {
                setPreviewDiff(null);
                setRowPosition(pos);
                setPage(pos === "bottom" ? totalPages : 1);
              }}
              activeColumnFilterCount={Object.keys(columnFilters).length}
              onClearColumnFilters={() => {
                setPreviewDiff(null);
                setColumnFilters({});
                setRowPosition("top");
                setPage(1);
              }}
              page={page}
              totalPages={totalPages}
              onPageChange={(nextPage) => {
                setPreviewDiff(null);
                setRowPosition("top");
                setPage(nextPage);
              }}
              rowLimit={rowLimit}
              onRowLimitChange={(limit) => {
                setPreviewDiff(null);
                setRowLimit(limit);
                setRowPosition("top");
                setPage(1);
              }}
              displayedCount={displayedRows.length}
              totalRows={dataset.row_count}
              filteredRows={previewDiff ? previewDiff.total_rows : filteredRows}
              previewDiff={previewDiff}
              onClearPreview={() => setPreviewDiff(null)}
            />

            <DataTable
              rows={displayedRows}
              columns={displayedCols}
              loading={rowsLoading}
              sortBy={sortBy}
              sortDir={sortDir}
              onSort={handleSort}
              columnFilters={columnFilters}
              onColumnFilterChange={handleColumnFilterChange}
              changedCells={previewDiff?.changed_cells}
              isPreviewMode={Boolean(previewDiff)}
            />

            <HistoryDrawer
              history={dataset.history}
              canUndo={dataset.can_undo}
              onUndo={() => void handleUndo()}
              onReset={handleReset}
              busy={busy}
            />
          </main>

          {/* Center <-> Right Resize Handle */}
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize operation settings panel"
            aria-valuenow={rightWidth}
            aria-valuemin={MIN_RIGHT_WIDTH}
            aria-valuemax={MAX_RIGHT_WIDTH}
            tabIndex={0}
            onPointerDown={(e) => {
              e.preventDefault();
              startResize("right", e.clientX);
            }}
            onKeyDown={(e) => {
              const containerW = workspaceRef.current?.clientWidth ?? window.innerWidth;
              const maxRight = Math.min(MAX_RIGHT_WIDTH, containerW - leftWidth - MIN_CENTER_WIDTH);
              if (e.key === "ArrowLeft") setRightWidth((w) => Math.min(maxRight, w + 16));
              if (e.key === "ArrowRight") setRightWidth((w) => Math.max(MIN_RIGHT_WIDTH, w - 16));
            }}
            className={`hidden lg:flex w-1.5 shrink-0 cursor-col-resize items-center justify-center transition-colors select-none hover:bg-primary/35 ${
              draggingSide === "right" ? "bg-primary/50" : "bg-transparent"
            }`}
            title="Drag to resize Operation Settings panel"
          >
            <div className="h-10 w-0.5 rounded-full bg-border" />
          </div>

          {/* Desktop Right Settings Panel (resizable with min-width) */}
          <div
            className="hidden h-full shrink-0 lg:block"
            style={{ width: `${rightWidth}px`, minWidth: `${MIN_RIGHT_WIDTH}px` }}
          >
            <OperationPanel
              operation={selectedOp}
              columns={dataset.columns}
              busy={busy}
              applyVersion={applyVersion}
              previewDiff={previewDiff}
              onPreview={handlePreviewOperation}
              onApply={handleApplyOperation}
              sheetCount={dataset.sheets.length}
              onQuickCleanAllSheets={handleQuickCleanAllSheets}
            />
          </div>

          {/* Mobile Operations Drawer */}
          {mobileOpsOpen && (
            <div className="fixed inset-0 z-50 flex lg:hidden">
              <div
                className="fixed inset-0 bg-black/50"
                onClick={() => setMobileOpsOpen(false)}
              />
              <div className="relative z-10 flex h-full w-80 max-w-[85vw] flex-col bg-card shadow-xl">
                <div className="flex items-center justify-between border-b border-border px-3 py-2.5">
                  <span className="text-sm font-semibold">Operations</span>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setMobileOpsOpen(false)}
                    aria-label="Close operations drawer"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
                <div className="flex-1 overflow-hidden">
                  <OperationsSidebar
                    selectedOpId={selectedOp.id}
                    onSelectOp={(op) => {
                      setSelectedOp(op);
                      setPreviewDiff(null);
                      setMobileOpsOpen(false);
                      setMobileSettingsOpen(true);
                    }}
                    searchInputRef={searchOpsInputRef}
                    onQuickCleanClick={() => {
                      setMobileOpsOpen(false);
                      setMobileSettingsOpen(true);
                    }}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Mobile Settings Drawer */}
          {mobileSettingsOpen && (
            <div className="fixed inset-0 z-50 flex justify-end lg:hidden">
              <div
                className="fixed inset-0 bg-black/50"
                onClick={() => setMobileSettingsOpen(false)}
              />
              <div className="relative z-10 flex h-full w-96 max-w-[90vw] flex-col bg-card shadow-xl">
                <div className="flex items-center justify-between border-b border-border px-3 py-2.5">
                  <span className="text-sm font-semibold">Operation Settings</span>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setMobileSettingsOpen(false)}
                    aria-label="Close settings drawer"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
                <div className="flex-1 overflow-hidden">
                  <OperationPanel
                    operation={selectedOp}
                    columns={dataset.columns}
                    busy={busy}
                    applyVersion={applyVersion}
                    previewDiff={previewDiff}
                    onPreview={handlePreviewOperation}
                    onApply={handleApplyOperation}
                    sheetCount={dataset.sheets.length}
                    onQuickCleanAllSheets={handleQuickCleanAllSheets}
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      <UploadModal
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        onUploaded={handleSessionLoaded}
        currentFilename={dataset?.filename ?? null}
        currentStepCount={dataset?.history.length ?? 0}
      />

      <DatasetInfoModal open={infoOpen} onOpenChange={setInfoOpen} />

      <ExportModal
        open={exportOpen}
        onOpenChange={setExportOpen}
        onDownloaded={(filename) => pushToast("success", `Downloaded '${filename}'. Check your Downloads folder.`)}
        onSessionDeletedAfterExport={() => {
          setDataset(null);
          setRows([]);
          setPreviewDiff(null);
          pushToast("info", "Session data deleted after export.");
        }}
      />

      <ConfirmDialog
        open={confirmState.open}
        onOpenChange={(open) => setConfirmState((s) => ({ ...s, open }))}
        title={confirmState.title}
        message={confirmState.message}
        onConfirm={confirmState.onConfirm}
      />

      <GuidedTour active={Boolean(dataset)} />
    </div>
  );
}
