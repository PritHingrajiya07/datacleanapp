import { AlertCircle, AlertTriangle, FileSpreadsheet, Upload } from "lucide-react";
import * as React from "react";

import { loadSampleDataset, type SampleDatasetKey, uploadDatasetFile } from "@/api/client";
import { Button, Modal } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import type { DatasetMeta } from "@/types/dataset";

interface UploadModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUploaded: (meta: DatasetMeta) => void;
  /** Name of the dataset already loaded (if any), so we can warn before replacing it. */
  currentFilename?: string | null;
  currentStepCount?: number;
}

export function UploadModal({
  open,
  onOpenChange,
  onUploaded,
  currentFilename = null,
  currentStepCount = 0,
}: UploadModalProps) {
  const [dragging, setDragging] = React.useState(false);
  const [uploading, setUploading] = React.useState(false);
  const [progress, setProgress] = React.useState(0);
  const [error, setError] = React.useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const ACCEPTED_EXTS = [".xlsx", ".xlsm", ".xls", ".xlsb", ".csv"];

  const handleFile = async (file: File) => {
    const lower = file.name.toLowerCase();
    if (!ACCEPTED_EXTS.some((ext) => lower.endsWith(ext))) {
      setError("Unsupported file type. Please choose an Excel (.xlsx, .xlsm, .xls, .xlsb) or CSV (.csv) file.");
      return;
    }
    if (file.size === 0) {
      setError("The selected file is empty (0 bytes).");
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      setError("File exceeds the 25 MB upload limit.");
      return;
    }

    setError(null);
    setUploading(true);
    setProgress(0);
    try {
      const meta = await uploadDatasetFile(file, setProgress);
      onUploaded(meta);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to upload file.");
    } finally {
      setUploading(false);
    }
  };

  const handleSample = async (sampleKey: SampleDatasetKey = "demo_data") => {
    setError(null);
    setUploading(true);
    setProgress(100);
    try {
      const meta = await loadSampleDataset(sampleKey);
      onUploaded(meta);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load sample dataset.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Upload Dataset"
      description="Upload an Excel (.xlsx, .xlsm, .xls, .xlsb) or CSV (.csv) file up to 25 MB, or start with a sample dataset."
    >
      <div className="space-y-4">
        <div
          role="button"
          tabIndex={0}
          aria-label="Drop Excel or CSV file here or press Enter to browse"
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const dropped = e.dataTransfer.files?.[0];
            if (dropped) void handleFile(dropped);
          }}
          onClick={() => fileInputRef.current?.click()}
          className={cn(
            "flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-8 text-center transition-colors",
            dragging
              ? "border-primary bg-accent/60"
              : "border-border hover:border-primary/60 hover:bg-muted/50",
            uploading && "pointer-events-none opacity-65",
          )}
        >
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-accent text-primary">
            <Upload className="h-6 w-6" />
          </div>
          <p className="text-base font-medium">
            Drag and drop your file here, or <span className="text-primary underline">browse</span>
          </p>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Supports .xlsx, .xlsm, .xls, .xlsb, and .csv up to 25 MB &bull; Leading zeros &amp; long IDs preserved
          </p>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xlsm,.xls,.xlsb,.csv"
            className="hidden"
            onChange={(e) => {
              const selected = e.target.files?.[0];
              if (selected) void handleFile(selected);
              e.target.value = "";
            }}
          />
        </div>

        {currentFilename && !uploading && (
          <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-900 dark:text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Loading a new file replaces <strong>{currentFilename}</strong>
              {currentStepCount > 0 ? ` and its ${currentStepCount} cleaning step(s)` : ""}. Export it first if you
              want to keep your changes.
            </span>
          </div>
        )}

        {uploading && (
          <div className="space-y-1.5" aria-live="polite">
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>
                {progress < 100
                  ? "Uploading file…"
                  : "Processing on the server (checking and reading your data)…"}
              </span>
              <span>{progress}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full bg-primary transition-all duration-200"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="border-t border-border pt-4">
          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Or try the demo dataset
          </p>
          <Button
            variant="outline"
            size="sm"
            disabled={uploading}
            onClick={() => void handleSample("demo_data")}
            className="w-full justify-start"
          >
            <FileSpreadsheet className="h-4 w-4 text-primary" />
            demo_data.xlsx
          </Button>
        </div>
      </div>
    </Modal>
  );
}
