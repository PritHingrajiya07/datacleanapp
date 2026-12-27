import { Search, Sparkles, X } from "lucide-react";
import * as React from "react";

import { Button, Input } from "@/components/ui/primitives";
import { OPERATION_GROUPS, OPERATIONS_CATALOG, type OperationMeta } from "@/data/operationsCatalog";
import { cn } from "@/lib/utils";

interface OperationsSidebarProps {
  selectedOpId: string;
  onSelectOp: (op: OperationMeta) => void;
  searchInputRef?: React.RefObject<HTMLInputElement>;
  onQuickCleanClick: () => void;
}

export function OperationsSidebar({
  selectedOpId,
  onSelectOp,
  searchInputRef,
  onQuickCleanClick,
}: OperationsSidebarProps) {
  const [query, setQuery] = React.useState("");

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return OPERATIONS_CATALOG;
    return OPERATIONS_CATALOG.filter(
      (op) =>
        op.name.toLowerCase().includes(q) ||
        op.shortDesc.toLowerCase().includes(q) ||
        op.group.toLowerCase().includes(q),
    );
  }, [query]);

  const quickOp = OPERATIONS_CATALOG.find((o) => o.id === "quick_clean_all");

  return (
    <aside
      aria-label="Cleaning operations"
      className="flex h-full w-full flex-col border-r border-border bg-card"
    >
      <div className="border-b border-border p-3.5 space-y-3">
        {quickOp && (
          <Button
            variant="primary"
            size="md"
            className="w-full justify-start font-semibold shadow-sm"
            onClick={() => {
              onSelectOp(quickOp);
              onQuickCleanClick();
            }}
          >
            <Sparkles className="h-4 w-4" />
            <span>Quick Clean All (1-Click)</span>
          </Button>
        )}

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <Input
            ref={searchInputRef}
            aria-label="Search operations (Ctrl+K)"
            placeholder="Search ops (Ctrl+K)..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-9 pr-8 text-sm"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear operation search"
              className="absolute right-2.5 top-2.5 rounded p-0.5 text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto overscroll-contain p-3 space-y-5">
        {OPERATION_GROUPS.filter((g) => g !== "Quick").map((group) => {
          const items = filtered.filter((op) => op.group === group);
          if (items.length === 0) return null;

          return (
            <div key={group}>
              <h2 className="mb-2 px-2.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {group}
              </h2>
              <ul className="space-y-1.5">
                {items.map((op) => {
                  const active = op.id === selectedOpId;
                  return (
                    <li key={op.id}>
                      <button
                        type="button"
                        onClick={() => onSelectOp(op)}
                        aria-current={active ? "true" : undefined}
                        className={cn(
                          "w-full rounded-lg px-3 py-2.5 text-left transition-colors",
                          active
                            ? "bg-accent text-accent-foreground ring-1 ring-primary/35"
                            : "hover:bg-muted/80 text-foreground",
                        )}
                      >
                        <span className="text-sm font-semibold leading-snug">{op.name}</span>
                        <p className="mt-1 text-xs leading-snug text-muted-foreground">
                          {op.shortDesc}
                        </p>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}

        {filtered.length === 0 && (
          <p className="px-2 py-6 text-center text-sm text-muted-foreground">
            No operations match &ldquo;{query}&rdquo;.
          </p>
        )}
      </nav>
    </aside>
  );
}
