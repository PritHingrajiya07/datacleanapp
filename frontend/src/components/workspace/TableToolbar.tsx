import {
  ArrowDownToLine,
  ArrowUpToLine,
  ChevronLeft,
  ChevronRight,
  Eye,
  FilterX,
  Search,
  X,
} from "lucide-react";
import * as React from "react";

import { Badge, Button, Select } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import type { PreviewDiffResponse } from "@/types/dataset";

interface TableToolbarProps {
  search: string;
  onSearchChange: (val: string) => void;
  rowPosition: "top" | "bottom";
  onRowPositionChange: (pos: "top" | "bottom") => void;
  activeColumnFilterCount: number;
  onClearColumnFilters: () => void;
  page: number;
  totalPages: number;
  onPageChange: (nextPage: number) => void;
  rowLimit: number;
  onRowLimitChange: (limit: number) => void;
  displayedCount: number;
  totalRows: number;
  filteredRows: number;
  previewDiff: PreviewDiffResponse | null;
  onClearPreview: () => void;
}

export function TableToolbar({
  search,
  onSearchChange,
  rowPosition,
  onRowPositionChange,
  activeColumnFilterCount,
  onClearColumnFilters,
  page,
  totalPages,
  onPageChange,
  rowLimit,
  onRowLimitChange,
  displayedCount,
  totalRows,
  filteredRows,
  previewDiff,
  onClearPreview,
}: TableToolbarProps) {
  const [pageDraft, setPageDraft] = React.useState(String(page));

  React.useEffect(() => {
    setPageDraft(String(page));
  }, [page]);

  const commitPageDraft = () => {
    const parsed = Number.parseInt(pageDraft.trim(), 10);
    if (Number.isNaN(parsed)) {
      setPageDraft(String(page));
      return;
    }
    const clamped = Math.max(1, Math.min(totalPages, parsed));
    setPageDraft(String(clamped));
    if (clamped !== page) {
      onPageChange(clamped);
    }
  };

  return (
    <div className="border-b border-border bg-card px-3 py-2 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="relative w-36 sm:w-44">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
            <input
              type="text"
              aria-label="Search rows across all columns"
              placeholder="Search..."
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              className="h-8 w-full rounded-md border border-input bg-background pl-8 pr-7 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
            />
            {search && (
              <button
                type="button"
                onClick={() => onSearchChange("")}
                aria-label="Clear search"
                className="absolute right-2 top-2 rounded p-0.5 text-muted-foreground hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {activeColumnFilterCount > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={onClearColumnFilters}
              className="h-8 px-2 text-xs border-primary/40 text-primary hover:bg-accent shrink-0"
              title="Clear all per-column filters"
            >
              <FilterX className="h-3.5 w-3.5" />
              <span>Clear ({activeColumnFilterCount})</span>
            </Button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span className="whitespace-nowrap">
            <strong className="text-foreground">{displayedCount.toLocaleString()}</strong> /{" "}
            <strong className="text-foreground">{filteredRows.toLocaleString()}</strong>
            {filteredRows !== totalRows && ` (${totalRows.toLocaleString()})`} rows
          </span>

          {/* Top / Bottom toggle */}
          <div
            role="group"
            aria-label="Jump to Top or Bottom rows"
            className="inline-flex items-center rounded-md border border-border bg-muted/60 p-0.5 shrink-0"
          >
            <button
              type="button"
              onClick={() => onRowPositionChange("top")}
              aria-pressed={rowPosition === "top" && page === 1}
              className={cn(
                "inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-semibold transition-colors",
                rowPosition === "top" && page === 1
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <ArrowUpToLine className="h-3 w-3" />
              Top
            </button>
            <button
              type="button"
              onClick={() => onRowPositionChange("bottom")}
              aria-pressed={rowPosition === "bottom"}
              className={cn(
                "inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-semibold transition-colors",
                rowPosition === "bottom"
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <ArrowDownToLine className="h-3 w-3" />
              Bottom
            </button>
          </div>

          <Select
            aria-label="Rows per page"
            value={rowLimit}
            onChange={(e) => onRowLimitChange(Number(e.target.value))}
            className="h-8 w-24 px-2 py-1 text-xs shrink-0"
          >
            <option value={10}>10 / pg</option>
            <option value={25}>25 / pg</option>
            <option value={50}>50 / pg</option>
            <option value={100}>100 / pg</option>
            <option value={250}>250 / pg</option>
            <option value={500}>500 / pg</option>
          </Select>

          {/* Editable Page Number Controls */}
          <div className="flex items-center gap-1 shrink-0">
            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8"
              disabled={page <= 1}
              onClick={() => onPageChange(page - 1)}
              aria-label="Previous page"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </Button>

            <div className="flex items-center gap-1">
              <input
                type="text"
                inputMode="numeric"
                aria-label="Page number"
                title="Enter page number and press Enter"
                value={pageDraft}
                onChange={(e) => setPageDraft(e.target.value.replace(/[^0-9]/g, ""))}
                onBlur={commitPageDraft}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    commitPageDraft();
                    (e.target as HTMLInputElement).blur();
                  } else if (e.key === "Escape") {
                    setPageDraft(String(page));
                    (e.target as HTMLInputElement).blur();
                  }
                }}
                className="h-8 w-12 rounded-md border border-input bg-background px-1.5 text-center text-xs font-semibold text-foreground shadow-sm focus-visible:outline-2 focus-visible:outline-ring"
              />
              <span className="font-medium text-foreground whitespace-nowrap">
                / {totalPages.toLocaleString()}
              </span>
            </div>

            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8"
              disabled={page >= totalPages}
              onClick={() => onPageChange(page + 1)}
              aria-label="Next page"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </div>

      {previewDiff && (
        <div
          role="status"
          className="space-y-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="success">
                <Eye className="mr-1 h-3.5 w-3.5" /> Preview only. Nothing changed yet
              </Badge>
              <span className="text-muted-foreground">
                {previewDiff.cells_affected.toLocaleString()} cell(s) &bull;{" "}
                {previewDiff.rows_affected.toLocaleString()} row(s) &bull;{" "}
                {previewDiff.columns_affected} column(s) affected
              </span>
            </div>
            <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={onClearPreview}>
              Exit Preview
            </Button>
          </div>
          <ul className="list-disc space-y-0.5 pl-4 text-foreground">
            {previewDiff.summary.split(" | ").map((part) => (
              <li key={part}>{part.replace(/^Quick Clean All finished: /, "")}</li>
            ))}
          </ul>
          {previewDiff.note && <p className="text-muted-foreground">{previewDiff.note}</p>}
          <p className="text-muted-foreground">
            Highlighted cells show what will change. Click <strong>Apply</strong> to keep these changes.
          </p>
        </div>
      )}
    </div>
  );
}
