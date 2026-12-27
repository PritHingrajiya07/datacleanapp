import * as React from "react";

import { fetchDatasetInfo } from "@/api/client";
import { Badge, Modal } from "@/components/ui/primitives";
import type { DatasetInfoResponse } from "@/types/dataset";

interface DatasetInfoModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function DatasetInfoModal({ open, onOpenChange }: DatasetInfoModalProps) {
  const [info, setInfo] = React.useState<DatasetInfoResponse | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setLoading(true);
    setError(null);
    fetchDatasetInfo()
      .then(setInfo)
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load dataset info."))
      .finally(() => setLoading(false));
  }, [open]);

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Dataset Info & Column Profile"
      description="Data types, missing counts, unique values, and sample rows."
      maxWidth="max-w-4xl"
    >
      {loading && <div className="h-40 animate-pulse rounded-lg bg-muted" />}
      {error && <p className="text-sm text-destructive">{error}</p>}
      {info && !loading && (
        <div className="space-y-5">
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-lg border border-border bg-muted/40 p-3">
              <p className="text-xs text-muted-foreground">Rows</p>
              <p className="text-lg font-semibold">{info.row_count.toLocaleString()}</p>
            </div>
            <div className="rounded-lg border border-border bg-muted/40 p-3">
              <p className="text-xs text-muted-foreground">Columns</p>
              <p className="text-lg font-semibold">{info.col_count}</p>
            </div>
            <div className="rounded-lg border border-border bg-muted/40 p-3">
              <p className="text-xs text-muted-foreground">Missing Cells</p>
              <p className="text-lg font-semibold">{info.total_missing.toLocaleString()}</p>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/70">
                <tr>
                  <th className="px-3 py-2 font-semibold">Column</th>
                  <th className="px-3 py-2 font-semibold">Dtype</th>
                  <th className="px-3 py-2 font-semibold">Non-Null</th>
                  <th className="px-3 py-2 font-semibold">Missing</th>
                  <th className="px-3 py-2 font-semibold">Unique</th>
                </tr>
              </thead>
              <tbody>
                {info.columns.map((col) => (
                  <tr key={col.name} className="border-b border-border/60 last:border-b-0">
                    <td className="px-3 py-2 font-medium">{col.name}</td>
                    <td className="px-3 py-2">
                      <Badge variant="accent">{col.dtype}</Badge>
                    </td>
                    <td className="px-3 py-2 font-mono">{col.non_null.toLocaleString()}</td>
                    <td className="px-3 py-2 font-mono">
                      {col.missing.toLocaleString()} ({col.missing_pct}%)
                    </td>
                    <td className="px-3 py-2 font-mono">{col.unique_count.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {info.sample_rows.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-foreground">Sample Rows (first 5)</p>
              <div className="overflow-x-auto rounded-lg border border-border">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border bg-muted/70">
                    <tr>
                      {info.columns.map((c) => (
                        <th key={c.name} className="px-2.5 py-1.5 font-semibold whitespace-nowrap">
                          {c.name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {info.sample_rows.map((row) => (
                      <tr key={row.__row_index} className="border-b border-border/60 last:border-b-0">
                        {info.columns.map((c) => (
                          <td key={c.name} className="px-2.5 py-1.5 font-mono whitespace-nowrap">
                            {row[c.name] === null || row[c.name] === undefined ? (
                              <span className="italic text-muted-foreground">&lt;missing&gt;</span>
                            ) : (
                              String(row[c.name])
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
