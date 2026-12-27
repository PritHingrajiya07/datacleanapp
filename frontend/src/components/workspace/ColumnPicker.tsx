import { Check, Search } from "lucide-react";
import * as React from "react";

import { Badge, Button, Input } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import type { ColumnKind, ColumnSchema } from "@/types/dataset";

interface ColumnPickerProps {
  columns: ColumnSchema[];
  selected: string[];
  onChange: (next: string[]) => void;
  mode: "single" | "multi" | "min2" | "optional_multi";
  validKinds?: ColumnKind[];
}

export function ColumnPicker({
  columns,
  selected,
  onChange,
  mode,
  validKinds,
}: ColumnPickerProps) {
  const [search, setSearch] = React.useState("");

  const eligibleColumns = React.useMemo(() => {
    if (!validKinds || validKinds.length === 0) return columns;
    return columns.filter((col) => validKinds.includes(col.kind));
  }, [columns, validKinds]);

  const filteredColumns = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return eligibleColumns;
    return eligibleColumns.filter((col) => col.name.toLowerCase().includes(q));
  }, [eligibleColumns, search]);

  const toggleCol = (name: string) => {
    if (mode === "single") {
      onChange([name]);
      return;
    }
    if (selected.includes(name)) {
      onChange(selected.filter((c) => c !== name));
    } else {
      onChange([...selected, name]);
    }
  };

  const selectAll = () => onChange(eligibleColumns.map((c) => c.name));
  const clearAll = () => onChange([]);

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold text-foreground">
          {mode === "single"
            ? "Target Column (choose 1)"
            : mode === "min2"
              ? "Target Columns (2+ in order)"
              : mode === "optional_multi"
                ? "Columns (empty = all)"
                : "Target Columns"}
        </span>
        {mode !== "single" && eligibleColumns.length > 0 && (
          <div className="flex items-center gap-1.5">
            <Button variant="ghost" size="sm" className="h-7 px-2.5 text-xs" onClick={selectAll}>
              Select all
            </Button>
            {selected.length > 0 && (
              <Button variant="ghost" size="sm" className="h-7 px-2.5 text-xs" onClick={clearAll}>
                Clear
              </Button>
            )}
          </div>
        )}
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
        <Input
          aria-label="Filter columns"
          placeholder="Search columns..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-9 text-sm"
        />
      </div>

      <div
        role="listbox"
        aria-multiselectable={mode !== "single"}
        className="rounded-lg border border-border bg-background p-2 space-y-1"
      >
        {filteredColumns.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">
            {eligibleColumns.length === 0
              ? "No eligible columns match this operation's data type."
              : "No columns match your search."}
          </p>
        ) : (
          filteredColumns.map((col) => {
            const isChecked = selected.includes(col.name);
            const orderNum = mode === "min2" && isChecked ? selected.indexOf(col.name) + 1 : null;
            return (
              <button
                key={col.name}
                type="button"
                role="option"
                aria-selected={isChecked}
                onClick={() => toggleCol(col.name)}
                className={cn(
                  "flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-sm transition-colors",
                  isChecked
                    ? "bg-accent text-accent-foreground font-medium"
                    : "hover:bg-muted text-foreground",
                )}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <span
                    className={cn(
                      "flex h-4 w-4 shrink-0 items-center justify-center border",
                      mode === "single" ? "rounded-full" : "rounded",
                      isChecked
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-input bg-card",
                    )}
                  >
                    {isChecked &&
                      (mode === "single" ? (
                        <span className="h-2 w-2 rounded-full bg-primary-foreground" />
                      ) : orderNum ? (
                        <span className="text-[11px] font-bold">{orderNum}</span>
                      ) : (
                        <Check className="h-3.5 w-3.5" />
                      ))}
                  </span>
                  <span className="truncate">{col.name}</span>
                </span>
                <Badge variant="neutral" className="shrink-0 text-xs">
                  {col.kind}
                </Badge>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
