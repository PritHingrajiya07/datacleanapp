import type {
  ApplyOperationResponse,
  ChartConfigOverride,
  ColumnValuesResponse,
  CustomChartSpec,
  CustomKpiSpec,
  DatasetInfoResponse,
  DatasetMeta,
  DateFilterSpec,
  ExportSummaryResponse,
  PreviewDiffResponse,
  RowsPageResponse,
  VisualDashboardResponse,
} from "@/types/dataset";

class ApiError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let detail = `Request failed (${res.status}).`;
    try {
      const body = (await res.json()) as { detail?: string };
      if (body.detail) detail = body.detail;
    } catch {
      // Ignore JSON parse failure
    }
    throw new ApiError(detail, res.status);
  }
  return (await res.json()) as T;
}

export function uploadDatasetFile(
  file: File,
  onProgress?: (pct: number) => void,
  sheetName?: string,
): Promise<DatasetMeta> {
  return new Promise((resolve, reject) => {
    const formData = new FormData();
    formData.append("file", file);
    if (sheetName) {
      formData.append("sheet_name", sheetName);
    }

    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/sessions/upload");
    xhr.withCredentials = true;

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && onProgress) {
        onProgress(Math.round((evt.loaded / evt.total) * 100));
      }
    };

    xhr.onload = () => {
      let parsed: { detail?: string } = {};
      try {
        parsed = JSON.parse(xhr.responseText || "{}") as { detail?: string };
      } catch {
        if (xhr.status >= 502 && xhr.status <= 504) {
          reject(new ApiError("Backend server is not reachable. Start the backend server and try again.", xhr.status));
          return;
        }
        reject(new ApiError("Unexpected response while uploading file.", xhr.status));
        return;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(parsed as DatasetMeta);
      } else if ((xhr.status >= 502 && xhr.status <= 504) || (xhr.status === 500 && !parsed.detail)) {
        reject(
          new ApiError(
            "Backend server is not reachable. Start the backend server (port 8000) and try again.",
            xhr.status,
          ),
        );
      } else {
        reject(new ApiError(parsed.detail || `Upload failed (${xhr.status}).`, xhr.status));
      }
    };

    xhr.onerror = () => {
      reject(new ApiError("Network error during upload. Check that the backend server is running.", 0));
    };

    xhr.send(formData);
  });
}

export type SampleDatasetKey = "demo_data";

export async function loadSampleDataset(
  sampleKey: SampleDatasetKey = "demo_data",
): Promise<DatasetMeta> {
  const res = await fetch("/api/sessions/sample", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sample_key: sampleKey }),
  });
  return handleResponse<DatasetMeta>(res);
}

export async function switchExcelSheet(sheetName: string): Promise<DatasetMeta> {
  const res = await fetch("/api/sessions/current/sheet", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sheet_name: sheetName }),
  });
  return handleResponse<DatasetMeta>(res);
}

export async function deleteCurrentSession(): Promise<{ message: string }> {
  const res = await fetch("/api/sessions/current", {
    method: "DELETE",
    credentials: "include",
  });
  return handleResponse<{ message: string }>(res);
}

export async function fetchDatasetMeta(): Promise<DatasetMeta> {
  const res = await fetch("/api/dataset", { credentials: "include" });
  return handleResponse<DatasetMeta>(res);
}

export async function fetchDatasetRows(params: {
  page: number;
  pageSize: number;
  position?: "top" | "bottom";
  sortBy: string | null;
  sortDir: "asc" | "desc";
  search: string;
  columnFilters?: Record<string, string[]>;
}): Promise<RowsPageResponse> {
  const qs = new URLSearchParams({
    page: String(params.page),
    page_size: String(params.pageSize),
    position: params.position ?? "top",
    sort_dir: params.sortDir,
    search: params.search,
  });
  if (params.sortBy) {
    qs.set("sort_by", params.sortBy);
  }
  const activeFilters = Object.fromEntries(
    Object.entries(params.columnFilters ?? {}).filter(([, vals]) => vals.length > 0),
  );
  if (Object.keys(activeFilters).length > 0) {
    qs.set("column_filters", JSON.stringify(activeFilters));
  }
  const res = await fetch(`/api/dataset/rows?${qs.toString()}`, {
    credentials: "include",
  });
  return handleResponse<RowsPageResponse>(res);
}

export async function fetchColumnValues(
  column: string,
  search = "",
): Promise<ColumnValuesResponse> {
  const qs = new URLSearchParams({ column, search, limit: "250" });
  const res = await fetch(`/api/dataset/column-values?${qs.toString()}`, {
    credentials: "include",
  });
  return handleResponse<ColumnValuesResponse>(res);
}

export async function fetchDatasetInfo(): Promise<DatasetInfoResponse> {
  const res = await fetch("/api/dataset/info", { credentials: "include" });
  return handleResponse<DatasetInfoResponse>(res);
}

export async function undoOperation(): Promise<DatasetMeta> {
  const res = await fetch("/api/dataset/undo", {
    method: "POST",
    credentials: "include",
  });
  return handleResponse<DatasetMeta>(res);
}

export async function redoOperation(): Promise<DatasetMeta> {
  const res = await fetch("/api/dataset/redo", {
    method: "POST",
    credentials: "include",
  });
  return handleResponse<DatasetMeta>(res);
}

export async function resetDataset(): Promise<DatasetMeta> {
  const res = await fetch("/api/dataset/reset", {
    method: "POST",
    credentials: "include",
  });
  return handleResponse<DatasetMeta>(res);
}

export async function previewOperation(payload: {
  operation: string;
  columns: string[];
  params: Record<string, unknown>;
  page: number;
  pageSize: number;
  position?: "top" | "bottom";
  sortBy: string | null;
  sortDir: "asc" | "desc";
  search: string;
  columnFilters?: Record<string, string[]>;
}): Promise<PreviewDiffResponse> {
  const res = await fetch("/api/operations/preview", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      operation: payload.operation,
      columns: payload.columns,
      params: payload.params,
      page: payload.page,
      page_size: payload.pageSize,
      position: payload.position ?? "top",
      sort_by: payload.sortBy,
      sort_dir: payload.sortDir,
      search: payload.search,
      column_filters: payload.columnFilters ?? {},
    }),
  });
  return handleResponse<PreviewDiffResponse>(res);
}

export async function applyOperation(payload: {
  operation: string;
  columns: string[];
  params: Record<string, unknown>;
}): Promise<ApplyOperationResponse> {
  const res = await fetch("/api/operations/apply", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return handleResponse<ApplyOperationResponse>(res);
}

/** Run Quick Clean on every sheet of the uploaded Excel workbook (each sheet keeps its own Undo). */
export async function quickCleanAllSheets(autoFix: boolean): Promise<ApplyOperationResponse> {
  const res = await fetch("/api/operations/quick-clean-all-sheets", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ auto_fix: autoFix }),
  });
  return handleResponse<ApplyOperationResponse>(res);
}

export async function fetchExportSummary(): Promise<ExportSummaryResponse> {
  const res = await fetch("/api/export/summary", { credentials: "include" });
  return handleResponse<ExportSummaryResponse>(res);
}

function filenameFromDisposition(header: string | null, fallback: string): string {
  if (!header) return fallback;
  const utf8 = /filename\*=utf-8''([^;]+)/i.exec(header);
  if (utf8) return decodeURIComponent(utf8[1]);
  const plain = /filename="?([^";]+)"?/i.exec(header);
  return plain ? plain[1] : fallback;
}

/**
 * Build the export on the server and save it through the browser.
 * Fetching (instead of a plain link) lets the UI show progress and a clear error if it fails.
 */
export async function downloadExport(
  format: "xlsx" | "csv" | "both",
  deleteSession: boolean,
): Promise<string> {
  const qs = new URLSearchParams({ format, delete_session: String(deleteSession) });
  const res = await fetch(`/api/export/download?${qs.toString()}`, { credentials: "include" });
  if (!res.ok) {
    await handleResponse<never>(res);
  }
  const blob = await res.blob();
  const filename = filenameFromDisposition(res.headers.get("Content-Disposition"), `cleaned.${format === "both" ? "zip" : format}`);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return filename;
}

export async function fetchVisualDashboard(payload?: {
  dateFilter?: DateFilterSpec | null;
  slicers?: Record<string, string[]>;
  chartOverrides?: Record<string, ChartConfigOverride>;
  customCharts?: CustomChartSpec[];
  customKpis?: CustomKpiSpec[];
}): Promise<VisualDashboardResponse> {
  const hasSlicers =
    payload?.slicers !== undefined && Object.keys(payload.slicers).length > 0;
  const hasOverrides =
    payload?.chartOverrides !== undefined &&
    Object.keys(payload.chartOverrides).length > 0;
  const hasCustomCharts =
    payload?.customCharts !== undefined && payload.customCharts.length > 0;
  const hasCustomKpis =
    payload?.customKpis !== undefined && payload.customKpis.length > 0;

  if (!payload || (!payload.dateFilter && !hasSlicers && !hasOverrides && !hasCustomCharts && !hasCustomKpis)) {
    const res = await fetch("/api/analytics/visuals", { credentials: "include" });
    return handleResponse<VisualDashboardResponse>(res);
  }
  const res = await fetch("/api/analytics/visuals", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      date_filter: payload.dateFilter ?? null,
      slicers: payload.slicers ?? {},
      chart_overrides: payload.chartOverrides ?? {},
      custom_charts: payload.customCharts ?? [],
      custom_kpis: payload.customKpis ?? [],
    }),
  });
  return handleResponse<VisualDashboardResponse>(res);
}
