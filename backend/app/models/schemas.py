"""Pydantic v2 request and response models."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field


class ColumnSchema(BaseModel):
    name: str
    dtype: str
    kind: Literal["text", "number", "date", "boolean", "unknown"]
    non_null: int
    missing: int
    missing_pct: float


class ColumnInfoDetail(ColumnSchema):
    unique_count: int


class HistoryEntry(BaseModel):
    step_index: int
    operation: str
    label: str
    summary: str
    rows_before: int
    rows_after: int
    cols_before: int
    cols_after: int
    timestamp: str


class DatasetMetaResponse(BaseModel):
    session_id: str
    filename: str
    file_format: Literal["excel", "csv"]
    sheet_name: str | None = None
    sheets: list[str] = Field(default_factory=list)
    row_count: int
    col_count: int
    original_row_count: int
    original_col_count: int
    columns: list[ColumnSchema]
    can_undo: bool
    can_redo: bool
    undo_count: int
    redo_count: int
    history: list[HistoryEntry]


class RowsPageResponse(BaseModel):
    rows: list[dict[str, Any]]
    total_rows: int
    filtered_rows: int
    page: int
    page_size: int
    total_pages: int
    columns: list[ColumnSchema]


class DatasetInfoResponse(BaseModel):
    row_count: int
    col_count: int
    total_missing: int
    columns: list[ColumnInfoDetail]
    sample_rows: list[dict[str, Any]]


class SheetSelectRequest(BaseModel):
    sheet_name: str


class SampleLoadRequest(BaseModel):
    sample_key: Literal["demo_data"] = "demo_data"


class OperationRequest(BaseModel):
    operation: str
    columns: list[str] = Field(default_factory=list)
    params: dict[str, Any] = Field(default_factory=dict)
    page: int = Field(default=1, ge=1)
    page_size: int = Field(default=100, ge=1, le=500)
    position: Literal["top", "bottom"] = "top"
    sort_by: str | None = None
    sort_dir: Literal["asc", "desc"] = "asc"
    search: str = ""
    column_filters: dict[str, list[str] | str] = Field(default_factory=dict)


class ColumnValueOption(BaseModel):
    value: str
    label: str
    count: int
    is_missing: bool = False


class ColumnValuesResponse(BaseModel):
    column: str
    total_unique: int
    truncated: bool
    values: list[ColumnValueOption]


class ChangedCell(BaseModel):
    row_index: int
    column: str
    before: Any
    after: Any


class PreviewDiffResponse(BaseModel):
    operation: str
    summary: str
    cells_affected: int
    rows_affected: int
    columns_affected: int
    rows_delta: int
    cols_delta: int
    requires_confirmation: bool
    confirmation_message: str | None = None
    note: str | None = None
    changed_cells: list[ChangedCell]
    preview_rows: list[dict[str, Any]]
    preview_columns: list[ColumnSchema]
    total_rows: int
    page: int
    page_size: int


class QuickCleanSheetsRequest(BaseModel):
    auto_fix: bool = False


class ApplyOperationResponse(BaseModel):
    summary: str
    dataset: DatasetMetaResponse


class ExportSummaryResponse(BaseModel):
    original_filename: str
    xlsx_filename: str
    csv_filename: str
    original_rows: int
    original_cols: int
    final_rows: int
    final_cols: int
    sheet_count: int = 1
    sheet_names: list[str] = Field(default_factory=list)
    steps_applied: list[HistoryEntry]


ChartType = Literal[
    "kpi_cards",
    "line",
    "bar",
    "horizontal_bar",
    "combo",
    "pie",
    "donut",
    "grouped_bar",
]

CustomChartType = Literal[
    "line",
    "bar",
    "horizontal_bar",
    "combo",
    "pie",
    "donut",
    "grouped_bar",
]

AggFunc = Literal["sum", "mean", "count", "min", "max", "median"]
KpiAggFunc = Literal["sum", "mean", "count", "nunique", "min", "max", "median"]
Granularity = Literal["auto", "daily", "monthly", "yearly"]


class DateFilterSpec(BaseModel):
    column: str
    start_date: str | None = None
    end_date: str | None = None


class ChartConfigOverride(BaseModel):
    x_col: str | None = None
    y_col: str | None = None
    agg: AggFunc | None = None
    series_col: str | None = None
    line_col: str | None = None
    granularity: Granularity | None = None


class CustomChartSpec(BaseModel):
    id: str
    chart_type: CustomChartType
    title: str | None = None
    x_col: str
    y_col: str | None = "__count__"
    agg: AggFunc = "sum"
    series_col: str | None = None
    line_col: str | None = None
    granularity: Granularity = "auto"


class CustomKpiSpec(BaseModel):
    id: str
    column: str
    agg: KpiAggFunc = "sum"
    title: str | None = None


class VisualQueryRequest(BaseModel):
    date_filter: DateFilterSpec | None = None
    slicers: dict[str, list[str]] = Field(default_factory=dict)
    chart_overrides: dict[str, ChartConfigOverride] = Field(default_factory=dict)
    custom_charts: list[CustomChartSpec] = Field(default_factory=list)
    custom_kpis: list[CustomKpiSpec] = Field(default_factory=list)


class DateRangeOption(BaseModel):
    column: str
    min_date: str
    max_date: str


class SlicerColumnOption(BaseModel):
    column: str
    role: str
    unique_count: int
    values: list[str] = Field(default_factory=list)
    priority: bool = False


class ColumnOption(BaseModel):
    name: str
    role: Literal["measure", "date", "category", "boolean", "text"]


class ChartConfigSpec(BaseModel):
    x_col: str | None = None
    y_col: str | None = None
    agg: AggFunc = "sum"
    series_col: str | None = None
    line_col: str | None = None
    granularity: Granularity = "auto"
    supports_x: bool = False
    supports_y: bool = False
    supports_agg: bool = False
    supports_series: bool = False
    supports_granularity: bool = False
    customized: bool = False
    is_custom: bool = False


class KpiCardItem(BaseModel):
    id: str
    title: str
    value: str
    subtitle: str
    badge: str | None = None
    is_custom: bool = False
    is_mixed_currency: bool = False
    currencies_found: list[str] = Field(default_factory=list)


class ChartSeries(BaseModel):
    key: str
    label: str


class VisualChart(BaseModel):
    id: str
    chart_type: ChartType
    title: str
    subtitle: str
    insight: str
    formula_note: str
    x_label: str = ""
    y_label: str = ""
    value_prefix: str = ""
    value_suffix: str = ""
    secondary_prefix: str = ""
    config: ChartConfigSpec = Field(default_factory=ChartConfigSpec)
    kpis: list[KpiCardItem] = Field(default_factory=list)
    data: list[dict[str, Any]] = Field(default_factory=list)
    series: list[ChartSeries] = Field(default_factory=list)


class VisualDashboardResponse(BaseModel):
    filename: str
    row_count: int
    total_rows_unfiltered: int = 0
    col_count: int
    headers_complicated: bool = False
    guidance_message: str | None = None
    detected_measures: list[str]
    detected_dates: list[str]
    detected_categories: list[str]
    detected_booleans: list[str]
    date_filter_options: list[DateRangeOption] = Field(default_factory=list)
    slicer_options: list[SlicerColumnOption] = Field(default_factory=list)
    all_columns: list[ColumnOption] = Field(default_factory=list)
    active_date_filter: DateFilterSpec | None = None
    active_slicers: dict[str, list[str]] = Field(default_factory=dict)
    charts: list[VisualChart]
