import { ChevronDown, ChevronUp, History, RotateCcw, Undo2 } from "lucide-react";
import * as React from "react";

import { Badge, Button } from "@/components/ui/primitives";
import type { HistoryEntry } from "@/types/dataset";

interface HistoryDrawerProps {
  history: HistoryEntry[];
  canUndo: boolean;
  onUndo: () => void;
  onReset: () => void;
  busy: boolean;
}

export function HistoryDrawer({
  history,
  canUndo,
  onUndo,
  onReset,
  busy,
}: HistoryDrawerProps) {
  const [expanded, setExpanded] = React.useState(false);

  return (
    <section
      aria-label="Cleaning history"
      className="border-t border-border bg-card"
    >
      <div className="flex items-center justify-between px-4 py-2.5">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="flex items-center gap-2 text-sm font-semibold text-foreground hover:text-primary"
          aria-expanded={expanded}
        >
          <History className="h-4 w-4 text-primary" />
          <span>History of Applied Steps</span>
          <Badge variant="neutral">{history.length}</Badge>
          {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
        </button>

        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            disabled={busy || !canUndo}
            onClick={onUndo}
          >
            <Undo2 className="h-3.5 w-3.5" />
            Undo Last
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={busy || history.length === 0}
            onClick={onReset}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset All
          </Button>
        </div>
      </div>

      {expanded && (
        <div className="max-h-52 overflow-y-auto border-t border-border px-4 py-3">
          {history.length === 0 ? (
            <p className="py-2 text-sm text-muted-foreground">
              No cleaning operations applied yet. Select an operation from the sidebar to begin.
            </p>
          ) : (
            <ol className="space-y-2">
              {history.map((item) => (
                <li
                  key={item.step_index}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-muted/30 px-3 py-2 text-sm"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <Badge variant="accent">#{item.step_index}</Badge>
                    <span className="font-semibold">{item.label}</span>
                    <span className="truncate text-muted-foreground" title={item.summary}>
                      {item.summary}
                    </span>
                  </div>
                  <span className="shrink-0 font-mono text-xs text-muted-foreground">
                    {item.rows_before}&times;{item.cols_before} &rarr; {item.rows_after}&times;
                    {item.cols_after}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </section>
  );
}
