import { AlertCircle, Download, FileSpreadsheet, FileText, Loader2, Package } from "lucide-react";
import * as React from "react";

import { downloadExport, fetchExportSummary } from "@/api/client";
import { Badge, Button, Modal } from "@/components/ui/primitives";
import type { ExportSummaryResponse } from "@/types/dataset";

interface ExportModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDownloaded: (filename: string) => void;
  onSessionDeletedAfterExport: () => void;
}

export function ExportModal({
  open,
  onOpenChange,
  onDownloaded,
  onSessionDeletedAfterExport,
}: ExportModalProps) {
  const [summary, setSummary] = React.useState<ExportSummaryResponse | null>(null);
  const [format, setFormat] = React.useState<"xlsx" | "csv" | "both">("both");
  const [deleteAfter, setDeleteAfter] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [downloading, setDownloading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setLoading(true);
    setError(null);
    fetchExportSummary()
      .then(setSummary)
      .catch((err: unknown) => {
        setSummary(null);
        setError(err instanceof Error ? err.message : "Could not load the export summary.");
      })
      .finally(() => setLoading(false));
  }, [open]);

  const handleDownload = async () => {
    setDownloading(true);
    setError(null);
    try {
      const filename = await downloadExport(format, deleteAfter);
      onDownloaded(filename);
      onOpenChange(false);
      if (deleteAfter) onSessionDeletedAfterExport();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The download failed. Please try again.");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Export Cleaned Dataset"
      description="Review your changes, then download an Excel file, a CSV file, or both."
      maxWidth="max-w-2xl"
    >
      {loading && <div className="h-32 animate-pulse rounded-lg bg-muted" />}
      {!loading && !summary && error && (
        <div role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {summary && !loading && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-muted/40 p-3 text-xs">
            <div>
              <p className="text-muted-foreground">Before Cleaning</p>
              <p className="mt-0.5 text-sm font-semibold">
                {summary.original_rows.toLocaleString()} rows &times; {summary.original_cols} cols
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">After Cleaning</p>
              <p className="mt-0.5 text-sm font-semibold text-primary">
                {summary.final_rows.toLocaleString()} rows &times; {summary.final_cols} cols
              </p>
            </div>
          </div>

          {summary.sheet_count > 1 && (
            <div className="rounded-lg border border-primary/30 bg-accent/60 p-3 text-xs space-y-1">
              <p className="font-semibold text-foreground">
                Multi-Sheet Excel Preservation ({summary.sheet_count} sheets)
              </p>
              <p className="text-muted-foreground">
                All sheets ({summary.sheet_names.join(", ")}) will be saved together in{" "}
                <strong className="text-foreground">{summary.xlsx_filename}</strong> with your
                cleaned changes preserved on every edited sheet.
              </p>
            </div>
          )}

          <div className="space-y-1.5">
            <p className="text-xs font-semibold">
              Steps Applied ({summary.steps_applied.length})
            </p>
            {summary.steps_applied.length === 0 ? (
              <p className="text-xs text-muted-foreground">No cleaning steps applied yet.</p>
            ) : (
              <ul className="max-h-28 overflow-y-auto rounded-lg border border-border p-2 space-y-1 text-xs">
                {summary.steps_applied.map((s) => (
                  <li key={s.step_index} className="flex items-center gap-2">
                    <Badge variant="accent">#{s.step_index}</Badge>
                    <span className="font-medium">{s.label}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold">Download Format</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <button
                type="button"
                onClick={() => setFormat("xlsx")}
                className={`flex flex-col items-start gap-1 rounded-lg border p-3 text-left text-xs transition-colors ${
                  format === "xlsx" ? "border-primary bg-accent text-accent-foreground" : "border-border hover:bg-muted"
                }`}
              >
                <FileSpreadsheet className="h-4 w-4 text-primary" />
                <span className="font-semibold">Excel (.xlsx)</span>
                <span className="truncate w-full text-[11px] opacity-80">{summary.xlsx_filename}</span>
                {summary.sheet_count > 1 && (
                  <span className="text-[11px] font-medium text-primary">All {summary.sheet_count} sheets in one file</span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setFormat("csv")}
                className={`flex flex-col items-start gap-1 rounded-lg border p-3 text-left text-xs transition-colors ${
                  format === "csv" ? "border-primary bg-accent text-accent-foreground" : "border-border hover:bg-muted"
                }`}
              >
                <FileText className="h-4 w-4 text-primary" />
                <span className="font-semibold">CSV (.csv)</span>
                <span className="truncate w-full text-[11px] opacity-80">{summary.csv_filename}</span>
                {summary.sheet_count > 1 && (
                  <span className="text-[11px] opacity-80">Open sheet only (CSV holds one sheet)</span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setFormat("both")}
                className={`flex flex-col items-start gap-1 rounded-lg border p-3 text-left text-xs transition-colors ${
                  format === "both" ? "border-primary bg-accent text-accent-foreground" : "border-border hover:bg-muted"
                }`}
              >
                <Package className="h-4 w-4 text-primary" />
                <span className="font-semibold">Both (.zip)</span>
                <span className="text-[11px] opacity-80">.xlsx + .csv bundle</span>
              </button>
            </div>
          </div>

          <label className="flex items-start gap-2 rounded-lg border border-border bg-muted/30 p-2.5 text-xs">
            <input
              type="checkbox"
              checked={deleteAfter}
              onChange={(e) => setDeleteAfter(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              Delete my data from the server right after the download finishes (otherwise it is deleted automatically after 1 hour of inactivity or when you close the site).
            </span>
          </label>

          <p className="text-[11px] text-muted-foreground">
            The file is saved to your browser's Downloads folder. Cells that start with =, +, - or @ are
            escaped so spreadsheet apps never run them as formulas.
          </p>

          {error && (
            <div role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            {downloading && (
              <span className="mr-auto text-xs text-muted-foreground" aria-live="polite">
                Preparing your file… large files can take up to a minute.
              </span>
            )}
            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={downloading}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => void handleDownload()} disabled={downloading}>
              {downloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              {downloading ? "Preparing…" : "Download Cleaned File"}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
