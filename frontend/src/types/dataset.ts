export type ColumnKind = "text" | "number" | "date" | "boolean" | "unknown";

export interface ColumnSchema {
  name: string;
  dtype: string;
  kind: ColumnKind;
  non_null: number;
  missing: number;
  missing_pct: number;
}

export interface ColumnInfoDetail extends ColumnSchema {
  unique_count: number;
}

export interface ColumnValueOption {
  value: string;
  label: string;
  count: number;
  is_missing: boolean;
}

export interface ColumnValuesResponse {
  column: string;
  total_unique: number;
  truncated: boolean;
  values: ColumnValueOption[];
}

export interface HistoryEntry {
  step_index: number;
  operation: string;
  label: string;
  summary: string;
  rows_before: number;
  rows_after: number;
  cols_before: number;
  cols_after: number;
  timestamp: string;
}

export interface DatasetMeta {
  session_id: string;
  filename: string;
  file_format: "excel" | "csv";
  sheet_name: string | null;
  sheets: string[];
  row_count: number;
  col_count: number;
  original_row_count: number;
  original_col_count: number;
  columns: ColumnSchema[];
  can_undo: boolean;
  can_redo: boolean;
  undo_count: number;
  redo_count: number;
  history: HistoryEntry[];
}

export type DataRow = Record<string, string | number | boolean | null> & {
  __row_index: number;
};

export interface RowsPageResponse {
  rows: DataRow[];
  total_rows: number;
  filtered_rows: number;
  page: number;
  page_size: number;
  total_pages: number;
  columns: ColumnSchema[];
}

export interface DatasetInfoResponse {
  row_count: number;
  col_count: number;
  total_missing: number;
  columns: ColumnInfoDetail[];
  sample_rows: DataRow[];
}

export interface ChangedCell {
  row_index: number;
  column: string;
  before: string | number | boolean | null;
  after: string | number | boolean | null;
}

export interface PreviewDiffResponse {
  operation: string;
  summary: string;
  cells_affected: number;
  rows_affected: number;
  columns_affected: number;
  rows_delta: number;
  cols_delta: number;
  requires_confirmation: boolean;
  confirmation_message: string | null;
  /** Plain-language explanation, e.g. renamed headers or rows that will be removed. */
  note: string | null;
  changed_cells: ChangedCell[];
  preview_rows: DataRow[];
  preview_columns: ColumnSchema[];
  total_rows: number;
  page: number;
  page_size: number;
}

export interface ApplyOperationResponse {
  summary: string;
  dataset: DatasetMeta;
}

export interface ExportSummaryResponse {
  original_filename: string;
  xlsx_filename: string;
  csv_filename: string;
  original_rows: number;
  original_cols: number;
  final_rows: number;
  final_cols: number;
  sheet_count: number;
  sheet_names: string[];
  steps_applied: HistoryEntry[];
}

export type ChartType =
  | "kpi_cards"
  | "line"
  | "bar"
  | "horizontal_bar"
  | "combo"
  | "pie"
  | "donut"
  | "grouped_bar";

export type CustomChartType =
  | "bar"
  | "horizontal_bar"
  | "combo"
  | "line"
  | "pie"
  | "donut"
  | "grouped_bar";

export type AggFunc = "sum" | "mean" | "count" | "min" | "max" | "median";
export type KpiAggFunc = "sum" | "mean" | "count" | "nunique" | "min" | "max" | "median";
export type Granularity = "auto" | "daily" | "monthly" | "yearly";

export interface DateFilterSpec {
  column: string;
  start_date?: string | null;
  end_date?: string | null;
}

export interface ChartConfigOverride {
  x_col?: string | null;
  y_col?: string | null;
  agg?: AggFunc | null;
  series_col?: string | null;
  /** Value drawn as the line in a column + line chart. */
  line_col?: string | null;
  granularity?: Granularity | null;
}

export interface CustomChartSpec {
  id: string;
  chart_type: CustomChartType;
  title?: string | null;
  x_col?: string | null;
  y_col?: string | null;
  agg: AggFunc;
  series_col?: string | null;
  line_col?: string | null;
  granularity: Granularity;
}

export interface CustomKpiSpec {
  id: string;
  column: string;
  agg: KpiAggFunc;
  title?: string | null;
}

export interface DateRangeOption {
  column: string;
  min_date: string;
  max_date: string;
}

export interface ColumnOption {
  name: string;
  role: "measure" | "date" | "category" | "boolean" | "text";
}

export interface SlicerColumnOption {
  column: string;
  role: string;
  unique_count: number;
  values: string[];
  truncated: boolean;
}

export interface ChartConfigSpec {
  x_col?: string | null;
  y_col?: string | null;
  agg: AggFunc;
  series_col?: string | null;
  line_col?: string | null;
  granularity: Granularity;
  supports_x: boolean;
  supports_y: boolean;
  supports_agg: boolean;
  supports_series: boolean;
  supports_granularity: boolean;
  customized: boolean;
  is_custom: boolean;
}

export interface KpiCardItem {
  id: string;
  title: string;
  value: string;
  subtitle: string;
  badge: string | null;
  is_custom?: boolean;
  is_mixed_currency?: boolean;
  currencies_found?: string[];
}

export interface ChartSeries {
  key: string;
  label: string;
}

export interface VisualChart {
  id: string;
  chart_type: ChartType;
  title: string;
  subtitle: string;
  insight: string;
  formula_note: string;
  x_label: string;
  y_label: string;
  value_prefix: string;
  value_suffix: string;
  /** Prefix (e.g. "$") for the line values of a column + line chart. */
  secondary_prefix: string;
  config: ChartConfigSpec;
  kpis: KpiCardItem[];
  data: Array<Record<string, string | number>>;
  series: ChartSeries[];
}

export interface VisualDashboardResponse {
  filename: string;
  row_count: number;
  total_rows_unfiltered: number;
  col_count: number;
  headers_complicated: boolean;
  guidance_message?: string | null;
  detected_measures: string[];
  detected_dates: string[];
  detected_categories: string[];
  detected_booleans: string[];
  date_filter_options: DateRangeOption[];
  slicer_options: SlicerColumnOption[];
  all_columns: ColumnOption[];
  active_date_filter: DateFilterSpec | null;
  active_slicers: Record<string, string[]>;
  charts: VisualChart[];
}
