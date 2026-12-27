import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
} from "@tanstack/react-table";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ArrowDown, ArrowUp, ArrowUpDown, Check, Filter, Search, X } from "lucide-react";
import * as React from "react";

import { fetchColumnValues } from "@/api/client";
import { Badge, Button, Input } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import type { ChangedCell, ColumnSchema, ColumnValueOption, DataRow } from "@/types/dataset";

interface DataTableProps {
  rows: DataRow[];
  columns: ColumnSchema[];
  loading: boolean;
  sortBy: string | null;
  sortDir: "asc" | "desc";
  onSort: (columnName: string) => void;
  columnFilters: Record<string, string[]>;
  onColumnFilterChange: (columnName: string, values: string[]) => void;
  changedCells?: ChangedCell[];
  isPreviewMode?: boolean;
}

interface FilterPopoverState {
  columnName: string;
  top: number;
  left: number;
}

function ColumnFilterPopover({
  state,
  activeValues,
  onApply,
  onClear,
  onClose,
}: {
  state: FilterPopoverState;
  activeValues: string[];
  onApply: (values: string[]) => void;
  onClear: () => void;
  onClose: () => void;
}) {
  const [search, setSearch] = React.useState("");
  const [options, setOptions] = React.useState<ColumnValueOption[]>([]);
  const [totalUnique, setTotalUnique] = React.useState(0);
  const [truncated, setTruncated] = React.useState(false);
  const [fetching, setFetching] = React.useState(true);
  const [selected, setSelected] = React.useState<string[]>(activeValues);
  const popoverRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    setSelected(activeValues);
  }, [activeValues, state.columnName]);

  React.useEffect(() => {
    let cancelled = false;
    setFetching(true);
    const timer = window.setTimeout(() => {
      fetchColumnValues(state.columnName, search)
        .then((res) => {
          if (cancelled) return;
          setOptions(res.values);
          setTotalUnique(res.total_unique);
          setTruncated(res.truncated);
        })
        .catch(() => {
          if (!cancelled) setOptions([]);
        })
        .finally(() => {
          if (!cancelled) setFetching(false);
        });
    }, 100);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [state.columnName, search]);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const onDown = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onDown);
    };
  }, [onClose]);

  const toggleVal = (val: string) => {
    setSelected((prev) =>
      prev.includes(val) ? prev.filter((item) => item !== val) : [...prev, val],
    );
  };

  return (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label={`Filter values in ${state.columnName}`}
      style={{ top: `${state.top}px`, left: `${state.left}px` }}
      className="fixed z-50 w-72 rounded-xl border border-border bg-card p-3.5 text-card-foreground shadow-xl"
    >
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{state.columnName}</p>
          <p className="text-xs text-muted-foreground">
            {totalUnique.toLocaleString()} distinct value(s)
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close filter dropdown"
          className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="relative mb-2">
        <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
        <Input
          autoFocus
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search cell values..."
          className="h-8 pl-8 text-xs"
        />
      </div>

      <div className="mb-2 flex items-center justify-between text-xs">
        <button
          type="button"
          onClick={() => setSelected(options.map((o) => o.value))}
          className="font-medium text-primary hover:underline"
        >
          Select visible ({options.length})
        </button>
        <button
          type="button"
          onClick={() => setSelected([])}
          className="font-medium text-muted-foreground hover:text-foreground hover:underline"
        >
          Unselect all
        </button>
      </div>

      <div className="max-h-52 overflow-y-auto rounded-lg border border-border bg-background p-1.5 space-y-1">
        {fetching ? (
          <div className="space-y-1.5 p-1">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-6 animate-pulse rounded bg-muted" />
            ))}
          </div>
        ) : options.length === 0 ? (
          <p className="py-4 text-center text-xs text-muted-foreground">No matching values.</p>
        ) : (
          options.map((opt) => {
            const checked = selected.includes(opt.value);
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => toggleVal(opt.value)}
                className={cn(
                  "flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors",
                  checked ? "bg-accent text-accent-foreground font-medium" : "hover:bg-muted",
                )}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    className={cn(
                      "flex h-4 w-4 shrink-0 items-center justify-center rounded border",
                      checked
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-input bg-card",
                    )}
                  >
                    {checked && <Check className="h-3 w-3" />}
                  </span>
                  <span
                    className={cn("truncate", opt.is_missing && "italic text-amber-700 dark:text-amber-300")}
                    title={opt.label}
                  >
                    {opt.label}
                  </span>
                </span>
                <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
                  {opt.count.toLocaleString()}
                </span>
              </button>
            );
          })
        )}
      </div>

      {truncated && (
        <p className="mt-1.5 text-[11px] text-muted-foreground">
          Showing top 250 values. Use search above to narrow down.
        </p>
      )}

      <div className="mt-3 flex items-center justify-between gap-2">
        <Button
          variant="ghost"
          size="sm"
          className="h-8 px-2.5 text-xs"
          onClick={() => {
            onClear();
            onClose();
          }}
        >
          Clear
        </Button>
        <Button
          variant="primary"
          size="sm"
          className="h-8 px-3 text-xs"
          onClick={() => {
            onApply(selected);
            onClose();
          }}
        >
          Apply ({selected.length})
        </Button>
      </div>
    </div>
  );
}

export function DataTable({
  rows,
  columns,
  loading,
  sortBy,
  sortDir,
  onSort,
  columnFilters,
  onColumnFilterChange,
  changedCells = [],
  isPreviewMode = false,
}: DataTableProps) {
  const scrollContainerRef = React.useRef<HTMLDivElement | null>(null);
  const [filterPopover, setFilterPopover] = React.useState<FilterPopoverState | null>(null);

  const diffLookup = React.useMemo(() => {
    const map = new Map<string, ChangedCell>();
    for (const c of changedCells) {
      map.set(`${c.row_index}::${c.column}`, c);
    }
    return map;
  }, [changedCells]);

  const openFilterForColumn = React.useCallback(
    (colName: string, triggerEl: HTMLButtonElement) => {
      const rect = triggerEl.getBoundingClientRect();
      const popoverWidth = 288;
      const left = Math.max(8, Math.min(window.innerWidth - popoverWidth - 12, rect.left - 180));
      const top = Math.min(window.innerHeight - 360, rect.bottom + 6);
      setFilterPopover((prev) =>
        prev?.columnName === colName ? null : { columnName: colName, top, left },
      );
    },
    [],
  );

  const tableColumns = React.useMemo<ColumnDef<DataRow>[]>(() => {
    const rowNumCol: ColumnDef<DataRow> = {
      id: "__row_num",
      header: () => <span className="text-[11px] font-semibold text-muted-foreground">#</span>,
      cell: ({ row }) => (
        <span className="font-mono text-[11px] text-muted-foreground">
          {row.original.__row_index + 1}
        </span>
      ),
      size: 44,
    };

    const dataCols: ColumnDef<DataRow>[] = columns.map((col) => ({
      id: col.name,
      accessorFn: (row) => row[col.name],
      size: 145,
      header: () => {
        const isSorted = sortBy === col.name;
        const activeFilterCount = columnFilters[col.name]?.length ?? 0;
        const kindVariant =
          col.kind === "number"
            ? "accent"
            : col.kind === "date"
              ? "success"
              : col.kind === "boolean"
                ? "warning"
                : "neutral";

        return (
          <div className="flex flex-col gap-0.5 text-left">
            <div className="flex items-center justify-between gap-1">
              <button
                type="button"
                onClick={() => onSort(col.name)}
                className="group flex min-w-0 flex-1 items-center gap-1 text-left text-xs font-semibold text-foreground hover:text-primary"
                aria-label={`Sort by ${col.name}`}
              >
                <span className="truncate" title={col.name}>
                  {col.name}
                </span>
                {isSorted ? (
                  sortDir === "asc" ? (
                    <ArrowUp className="h-3 w-3 shrink-0 text-primary" />
                  ) : (
                    <ArrowDown className="h-3 w-3 shrink-0 text-primary" />
                  )
                ) : (
                  <ArrowUpDown className="h-3 w-3 shrink-0 opacity-35 group-hover:opacity-80" />
                )}
              </button>

              <button
                type="button"
                onClick={(e) => openFilterForColumn(col.name, e.currentTarget)}
                aria-label={`Filter values in ${col.name}`}
                title={
                  activeFilterCount > 0
                    ? `${activeFilterCount} value(s) selected — click to edit filter`
                    : `Filter distinct values in ${col.name}`
                }
                className={cn(
                  "flex h-5 w-5 shrink-0 items-center justify-center rounded transition-colors",
                  activeFilterCount > 0
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <Filter className="h-3 w-3" />
              </button>
            </div>

            <div className="flex items-center gap-1">
              <Badge variant={kindVariant} className="px-1.5 py-0 text-[10px]">
                {col.dtype}
              </Badge>
              {col.missing > 0 && (
                <Badge variant="warning" className="px-1.5 py-0 text-[10px]">
                  {col.missing} NA
                </Badge>
              )}
              {activeFilterCount > 0 && (
                <Badge variant="accent" className="px-1.5 py-0 text-[10px]">
                  {activeFilterCount}
                </Badge>
              )}
            </div>
          </div>
        );
      },
      cell: ({ row }) => {
        const raw = row.original[col.name];
        const diff = isPreviewMode
          ? diffLookup.get(`${row.original.__row_index}::${col.name}`)
          : undefined;
        const isMissing = raw === null || raw === undefined || raw === "";

        if (diff) {
          return (
            <div
              className="flex flex-col rounded bg-emerald-500/15 px-1.5 py-0.5 ring-1 ring-emerald-500/40"
              title={`Before: ${diff.before ?? "<missing>"} -> After: ${diff.after ?? "<missing>"}`}
            >
              <span className="truncate text-[11px] line-through opacity-70">
                {diff.before === null || diff.before === undefined ? "<missing>" : String(diff.before)}
              </span>
              <span className="truncate text-xs font-medium text-emerald-700 dark:text-emerald-300">
                {diff.after === null || diff.after === undefined ? "<missing>" : String(diff.after)}
              </span>
            </div>
          );
        }

        if (isMissing) {
          return (
            <span className="inline-block rounded bg-amber-500/15 px-1.5 py-0.5 text-[11px] italic text-amber-800 dark:text-amber-300">
              &lt;missing&gt;
            </span>
          );
        }

        const text = String(raw);
        return (
          <span className="block truncate font-mono text-xs" title={text}>
            {text}
          </span>
        );
      },
    }));

    return [rowNumCol, ...dataCols];
  }, [columns, sortBy, sortDir, onSort, columnFilters, openFilterForColumn, diffLookup, isPreviewMode]);

  const table = useReactTable({
    data: rows,
    columns: tableColumns,
    getCoreRowModel: getCoreRowModel(),
  });

  const tableRows = table.getRowModel().rows;

  const rowVirtualizer = useVirtualizer({
    count: tableRows.length,
    getScrollElement: () => scrollContainerRef.current,
    estimateSize: () => 36,
    overscan: 14,
  });

  // Scroll back to the first row whenever a new page of data loads (apply, undo, sort, paging),
  // but not when entering/leaving a preview, so highlighted cells stay where the user was looking.
  const lastDataRowsRef = React.useRef(rows);
  React.useEffect(() => {
    if (isPreviewMode || rows === lastDataRowsRef.current) return;
    lastDataRowsRef.current = rows;
    scrollContainerRef.current?.scrollTo({ top: 0 });
  }, [rows, isPreviewMode]);

  const virtualItems = rowVirtualizer.getVirtualItems();
  const paddingTop = virtualItems.length > 0 ? virtualItems[0].start : 0;
  const paddingBottom =
    virtualItems.length > 0
      ? rowVirtualizer.getTotalSize() - virtualItems[virtualItems.length - 1].end
      : 0;

  return (
    <>
      <div
        ref={scrollContainerRef}
        className="relative flex-1 overflow-auto overscroll-contain bg-card"
        role="region"
        aria-label="Dataset table"
        tabIndex={0}
      >
        <table className="w-full border-collapse text-left text-sm">
          <thead className="sticky top-0 z-10 border-b border-border bg-muted/95 backdrop-blur">
            {table.getHeaderGroups().map((headerGroup) => (
              <tr key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <th
                    key={header.id}
                    style={{
                      minWidth: header.id === "__row_num" ? 44 : 135,
                      maxWidth: header.id === "__row_num" ? 52 : 200,
                    }}
                    className="border-r border-border/60 px-2.5 py-1.5 align-top last:border-r-0"
                  >
                    {header.isPlaceholder
                      ? null
                      : flexRender(header.column.columnDef.header, header.getContext())}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {loading && rows.length === 0 ? (
              <tr>
                <td colSpan={tableColumns.length} className="p-4">
                  <div className="space-y-2.5" aria-busy="true" aria-label="Loading rows">
                    {Array.from({ length: 8 }).map((_, i) => (
                      <div key={i} className="h-9 w-full animate-pulse rounded-md bg-muted" />
                    ))}
                  </div>
                </td>
              </tr>
            ) : !loading && rows.length === 0 ? (
              <tr>
                <td colSpan={tableColumns.length} className="p-10 text-center">
                  <p className="text-sm font-medium text-foreground">No matching rows to display</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Try clearing your column filters or search query above.
                  </p>
                </td>
              </tr>
            ) : (
              <>
                {paddingTop > 0 && (
                  <tr>
                    <td style={{ height: `${paddingTop}px` }} colSpan={tableColumns.length} />
                  </tr>
                )}
                {virtualItems.map((virtualRow) => {
                  const row = tableRows[virtualRow.index];
                  return (
                    <tr
                      key={row.id}
                      data-index={virtualRow.index}
                      ref={rowVirtualizer.measureElement}
                      className="border-b border-border/60 transition-colors hover:bg-muted/40"
                    >
                      {row.getVisibleCells().map((cell) => (
                        <td
                          key={cell.id}
                          style={{ maxWidth: cell.column.id === "__row_num" ? 52 : 200 }}
                          className="border-r border-border/40 px-2.5 py-1.5 align-middle last:border-r-0"
                        >
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      ))}
                    </tr>
                  );
                })}
                {paddingBottom > 0 && (
                  <tr>
                    <td style={{ height: `${paddingBottom}px` }} colSpan={tableColumns.length} />
                  </tr>
                )}
              </>
            )}
          </tbody>
        </table>
      </div>

      {filterPopover && (
        <ColumnFilterPopover
          state={filterPopover}
          activeValues={columnFilters[filterPopover.columnName] ?? []}
          onApply={(vals) => onColumnFilterChange(filterPopover.columnName, vals)}
          onClear={() => onColumnFilterChange(filterPopover.columnName, [])}
          onClose={() => setFilterPopover(null)}
        />
      )}
    </>
  );
}
