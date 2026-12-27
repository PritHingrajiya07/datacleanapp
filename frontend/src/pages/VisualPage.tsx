import {
  ArrowLeft,
  BarChart3,
  Calculator,
  Calendar,
  Check,
  ChevronDown,
  FileSpreadsheet,
  Filter,
  HelpCircle,
  ImageDown,
  // Info,
  Lightbulb,
  Loader2,
  // Plus,
  RefreshCw,
  // Trash2,
} from "lucide-react";
import * as React from "react";
import { Link } from "react-router-dom";
import { toCanvas } from "html-to-image";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  LabelList,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { fetchVisualDashboard } from "@/api/client";
import { BusinessInsightsCard } from "@/components/ui/BusinessInsightsCard";
import { Badge, Button, Card, Input, Select } from "@/components/ui/primitives";
import { ThemeSwitcher } from "@/components/ui/ThemeSwitcher";
import { useToast } from "@/components/ui/ToastProvider";
import type { ThemeMode } from "@/hooks/useTheme";
import type {
  // AggFunc,
  // CustomChartSpec,
  // CustomChartType,
  DateFilterSpec,
  SlicerColumnOption,
  VisualChart,
  VisualDashboardResponse,
} from "@/types/dataset";

interface VisualPageProps {
  themeMode: ThemeMode;
  onChangeThemeMode: (mode: ThemeMode) => void;
}

const CHART_COLORS = [
  "#4f46e5",
  "#0ea5e9",
  "#10b981",
  "#f59e0b",
  "#ec4899",
  "#8b5cf6",
  "#14b8a6",
  "#f97316",
];

const compactNumber = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

/** Short axis labels: 200000 -> 200K, 1500000 -> 1.5M. */
function formatAxisTick(val: number | string): string {
  return typeof val === "number" ? compactNumber.format(val) : String(val);
}

/** Convert a raw column name (e.g. unit_price, gender, age_group) into clean Title Case for UI display. */
function formatColumnLabel(col = ""): string {
  return col
    .replace(/_/g, " ")
    .trim()
    .replace(/\s+/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

/** Format KPI/chart titles and labels by converting snake_case tokens and dataset column names to Title Case. */
function formatDisplayLabel(text: string, columnNames: string[] = []): string {
  if (!text) return text;
  let result = text.replace(/\b[A-Za-z0-9]+(?:_[A-Za-z0-9]+)+\b/g, (token) => formatColumnLabel(token));
  if (columnNames.length > 0) {
    const sortedCols = [...columnNames].sort((a, b) => b.length - a.length);
    for (const col of sortedCols) {
      if (!col) continue;
      const formatted = formatColumnLabel(col);
      if (formatted === col) continue;
      const escaped = col.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      result = result.replace(new RegExp(`(?<![A-Za-z0-9_])${escaped}(?![A-Za-z0-9_])`, "g"), formatted);
    }
  }
  return result;
}

/* Commented out: custom chart builder feature is currently disabled
const BUILDER_CHART_TYPES: { value: CustomChartType; label: string }[] = [
  { value: "bar", label: "Bar chart" },
  { value: "horizontal_bar", label: "Horizontal bar (Top 10 ranking)" },
  { value: "combo", label: "Column + line (two values)" },
  { value: "line", label: "Line chart (trend over time)" },
  { value: "pie", label: "Pie chart" },
  { value: "donut", label: "Donut chart" },
];
*/

/**
 * Finish the chart picture: cut the empty strip off the bottom (it is drawn with spare room,
 * because the copy the library draws can come out a little taller than the page), then add an
 * even margin on every side.
 */
function finishPicture(
  canvas: HTMLCanvasElement,
  margin: number,
  background: string,
  blurPx = 0,
): HTMLCanvasElement {
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  const { width, height } = canvas;
  const bg = ctx.getImageData(0, height - 1, 1, 1).data;
  let lastContentRow = height - 1;
  for (let y = height - 1; y >= 0; y--) {
    const row = ctx.getImageData(0, y, width, 1).data;
    let blank = true;
    for (let i = 0; i < row.length; i += 4) {
      if (Math.abs(row[i] - bg[0]) > 8 || Math.abs(row[i + 1] - bg[1]) > 8 || Math.abs(row[i + 2] - bg[2]) > 8) {
        blank = false;
        break;
      }
    }
    if (!blank) {
      lastContentRow = y;
      break;
    }
  }
  const contentHeight = lastContentRow + 1;
  const out = document.createElement("canvas");
  out.width = width + margin * 2;
  out.height = contentHeight + margin * 2;
  const outCtx = out.getContext("2d");
  if (!outCtx) return canvas;
  outCtx.filter = "none";
  outCtx.fillStyle = background;
  outCtx.fillRect(0, 0, out.width, out.height);
  if (blurPx > 0) {
    outCtx.filter = `blur(${blurPx}px)`;
  }
  outCtx.drawImage(canvas, 0, 0, width, contentHeight, margin, margin, width, contentHeight);
  outCtx.filter = "none";
  return out;
}

/* Commented out: custom chart builder aggregations
const BUILDER_AGGS: { value: AggFunc; label: string }[] = [
  { value: "sum", label: "Sum" },
  { value: "mean", label: "Average" },
  { value: "count", label: "Count" },
  { value: "min", label: "Minimum" },
  { value: "max", label: "Maximum" },
  { value: "median", label: "Median" },
];
*/

function formatTooltipVal(val: number | string, prefix: string, suffix: string): string {
  if (typeof val === "number") {
    return `${prefix}${val.toLocaleString()}${suffix}`;
  }
  return `${prefix}${val}${suffix}`;
}

function ChartBody({
  chart,
  chartIndex = 0,
  columnNames = [],
}: {
  chart: VisualChart;
  chartIndex?: number;
  columnNames?: string[];
}) {
  const colorOffset = chartIndex % CHART_COLORS.length;
  const primaryColor = CHART_COLORS[colorOffset];
  const secondaryColor = CHART_COLORS[(colorOffset + 3) % CHART_COLORS.length];
  const tooltipStyle = {
    backgroundColor: "hsl(var(--card))",
    borderColor: "hsl(var(--border))",
    borderRadius: "0.5rem",
    color: "hsl(var(--foreground))",
    fontSize: "13px",
  };
  const tooltipItemStyle = { color: "hsl(var(--foreground))" };
  const tooltipLabelStyle = { color: "hsl(var(--foreground))", fontWeight: 600 };

  if (chart.data.length === 0) {
    return (
      <div className="flex h-[260px] items-center justify-center rounded-lg border border-dashed border-border text-sm text-muted-foreground">
        No matching rows for this chart under the active filter.
      </div>
    );
  }

  if (chart.chart_type === "line") {
    return (
      <ResponsiveContainer width="100%" height={290}>
        <LineChart data={chart.data} margin={{ top: 10, right: 20, left: 10, bottom: 10 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
          <XAxis dataKey="label" tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} />
          <YAxis tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} tickFormatter={formatAxisTick} width={52} />
          <Tooltip
            contentStyle={tooltipStyle}
            itemStyle={tooltipItemStyle}
            labelStyle={tooltipLabelStyle}
            formatter={(val: number) => [
              formatTooltipVal(val, chart.value_prefix, chart.value_suffix),
              formatDisplayLabel(chart.y_label || "Value", columnNames),
            ]}
          />
          <Line
            type="monotone"
            dataKey="value"
            name={formatDisplayLabel(chart.y_label, columnNames)}
            stroke={primaryColor}
            strokeWidth={2.5}
            dot={{ r: 4, fill: primaryColor }}
            activeDot={{ r: 6 }}
          />
        </LineChart>
      </ResponsiveContainer>
    );
  }

  if (chart.chart_type === "combo") {
    const barName = formatDisplayLabel(chart.series[0]?.label ?? chart.y_label, columnNames);
    const lineName = formatDisplayLabel(chart.series[1]?.label ?? "Line", columnNames);
    const many = chart.data.length > 6;
    return (
      <ResponsiveContainer width="100%" height={310}>
        <ComposedChart data={chart.data} margin={{ top: 10, right: 4, left: many ? 20 : 4, bottom: 6 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }}
            interval={chart.data.length > 16 ? "preserveStartEnd" : 0}
            angle={many ? -25 : 0}
            textAnchor={many ? "end" : "middle"}
            height={many ? 56 : 30}
          />
          <YAxis
            yAxisId="left"
            tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }}
            tickFormatter={formatAxisTick}
            width={52}
          />
          <YAxis
            yAxisId="right"
            orientation="right"
            tick={{ fontSize: 12, fill: secondaryColor }}
            tickFormatter={formatAxisTick}
            width={44}
          />
          <Tooltip
            contentStyle={tooltipStyle}
            itemStyle={tooltipItemStyle}
            labelStyle={tooltipLabelStyle}
            formatter={(val: number, name: string) => [
              formatTooltipVal(val, name === lineName ? chart.secondary_prefix : chart.value_prefix, ""),
              name,
            ]}
          />
          <Legend wrapperStyle={{ fontSize: "12px" }} />
          <Bar yAxisId="left" dataKey="value" name={barName} fill={primaryColor} radius={[6, 6, 0, 0]} maxBarSize={46} />
          <Line
            yAxisId="right"
            type="monotone"
            dataKey="line"
            name={lineName}
            stroke={secondaryColor}
            strokeWidth={2.5}
            dot={{ r: 3.5, fill: secondaryColor }}
            activeDot={{ r: 5 }}
          />
        </ComposedChart>
      </ResponsiveContainer>
    );
  }

  if (chart.chart_type === "bar") {
    return (
      <ResponsiveContainer width="100%" height={290}>
        <BarChart data={chart.data} margin={{ top: 10, right: 20, left: chart.data.length > 6 ? 36 : 10, bottom: 18 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }}
            interval={0}
            angle={chart.data.length > 6 ? -20 : 0}
            textAnchor={chart.data.length > 6 ? "end" : "middle"}
            height={chart.data.length > 6 ? 56 : 30}
          />
          <YAxis tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} tickFormatter={formatAxisTick} width={52} />
          <Tooltip
            contentStyle={tooltipStyle}
            itemStyle={tooltipItemStyle}
            labelStyle={tooltipLabelStyle}
            formatter={(val: number) => [
              formatTooltipVal(val, chart.value_prefix, chart.value_suffix),
              formatDisplayLabel(chart.y_label || "Value", columnNames),
            ]}
          />
          <Bar
            dataKey="value"
            name={formatDisplayLabel(chart.y_label, columnNames)}
            fill={primaryColor}
            radius={[6, 6, 0, 0]}
          >
            {chart.data.map((_, idx) => (
              <Cell key={idx} fill={CHART_COLORS[(idx + colorOffset) % CHART_COLORS.length]} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    );
  }

  if (chart.chart_type === "horizontal_bar") {
    const longestLabel = Math.max(...chart.data.map((d) => String(d.label ?? "").length), 4);
    return (
      <ResponsiveContainer width="100%" height={Math.max(280, chart.data.length * 32)}>
        <BarChart
          data={chart.data}
          layout="vertical"
          margin={{ top: 8, right: 56, left: 8, bottom: 8 }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
          <XAxis
            type="number"
            domain={[0, "auto"]}
            tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }}
            tickFormatter={formatAxisTick}
          />
          <YAxis
            type="category"
            dataKey="label"
            width={Math.min(190, Math.max(70, longestLabel * 7))}
            tick={{ fontSize: 12, fill: "hsl(var(--foreground))" }}
          />
          <Tooltip
            contentStyle={tooltipStyle}
            itemStyle={tooltipItemStyle}
            labelStyle={tooltipLabelStyle}
            formatter={(val: number) => [
              formatTooltipVal(val, chart.value_prefix, chart.value_suffix),
              formatDisplayLabel(chart.y_label || "Value", columnNames),
            ]}
          />
          <Bar
            dataKey="value"
            name={formatDisplayLabel(chart.y_label, columnNames)}
            fill={primaryColor}
            radius={[0, 6, 6, 0]}
          >
            {chart.data.map((_, idx) => (
              <Cell key={idx} fill={CHART_COLORS[(idx + colorOffset) % CHART_COLORS.length]} />
            ))}
            <LabelList
              dataKey="value"
              position="right"
              formatter={(v: number) => `${chart.value_prefix}${formatAxisTick(v)}`}
              style={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
            />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    );
  }

  if (chart.chart_type === "pie" || chart.chart_type === "donut") {
    const isDonut = chart.chart_type === "donut";
    return (
      <ResponsiveContainer width="100%" height={290}>
        <PieChart>
          <Pie
            data={chart.data}
            dataKey="value"
            nameKey="label"
            cx="50%"
            cy="50%"
            innerRadius={isDonut ? 62 : 0}
            outerRadius={100}
            paddingAngle={chart.data.length > 4 ? 1.5 : isDonut ? 3 : 1}
            minAngle={4}
            stroke="none"
          >
            {chart.data.map((_, idx) => (
              <Cell key={idx} fill={CHART_COLORS[(idx + colorOffset) % CHART_COLORS.length]} />
            ))}
          </Pie>
          <Tooltip
            contentStyle={tooltipStyle}
            itemStyle={tooltipItemStyle}
            labelStyle={tooltipLabelStyle}
            formatter={(val: number, name: string, item: { payload?: { pct?: number } }) => [
              `${formatTooltipVal(val, chart.value_prefix, chart.value_suffix)} (${item?.payload?.pct ?? ""}${
                item?.payload?.pct !== undefined ? "%" : ""
              })`,
              name,
            ]}
          />
          <Legend wrapperStyle={{ fontSize: "12px" }} />
        </PieChart>
      </ResponsiveContainer>
    );
  }

  if (chart.chart_type === "grouped_bar") {
    return (
      <ResponsiveContainer width="100%" height={290}>
        <BarChart data={chart.data} margin={{ top: 10, right: 20, left: 10, bottom: 10 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
          <XAxis dataKey="label" tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} />
          <YAxis tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} tickFormatter={formatAxisTick} width={52} />
          <Tooltip
            contentStyle={tooltipStyle}
            itemStyle={tooltipItemStyle}
            labelStyle={tooltipLabelStyle}
          />
          <Legend wrapperStyle={{ fontSize: "12px" }} />
          {chart.series.map((s, idx) => (
            <Bar
              key={s.key}
              dataKey={s.key}
              name={formatDisplayLabel(s.label, columnNames)}
              fill={CHART_COLORS[(idx + colorOffset) % CHART_COLORS.length]}
              radius={[4, 4, 0, 0]}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    );
  }

  return null;
}

const CHART_TYPE_LABELS: Record<string, string> = {
  line: "Line Chart",
  bar: "Bar Chart",
  horizontal_bar: "Top 10 Ranking",
  combo: "Column + Line",
  pie: "Pie Chart",
  donut: "Donut Chart",
  grouped_bar: "Grouped Bar",
};

function AutoSlicerControl({
  option,
  selectedValues,
  onChange,
  disabled = false,
}: {
  option: SlicerColumnOption;
  selectedValues: string[];
  onChange: (nextValues: string[]) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const containerRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [open]);

  const filteredValues = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return option.values;
    return option.values.filter((v) => v.toLowerCase().includes(q));
  }, [option.values, search]);

  const toggleValue = (val: string) => {
    if (selectedValues.includes(val)) {
      onChange(selectedValues.filter((v) => v !== val));
    } else {
      onChange([...selectedValues, val]);
    }
  };

  const summaryText =
    selectedValues.length === 0
      ? `All (${option.unique_count})`
      : selectedValues.length === 1
        ? selectedValues[0]
        : `${selectedValues.length} selected`;

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
        className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm transition-colors disabled:opacity-60 disabled:cursor-wait ${
          selectedValues.length > 0
            ? "border-primary/50 bg-accent text-foreground"
            : "border-border bg-background text-foreground hover:bg-muted/50"
        }`}
      >
        <span className="text-xs font-semibold text-muted-foreground">{formatColumnLabel(option.column)}:</span>
        <span className="max-w-[140px] truncate font-medium">{summaryText}</span>
        <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
      </button>

      {open && (
        <div className="absolute left-0 top-full z-40 mt-1.5 w-64 rounded-xl border border-border bg-card p-3 shadow-xl space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-foreground truncate">
              Filter {formatColumnLabel(option.column)}
            </span>
            {selectedValues.length > 0 && (
              <button
                type="button"
                onClick={() => onChange([])}
                className="text-xs font-medium text-primary hover:underline"
              >
                Clear
              </button>
            )}
          </div>

          {option.values.length > 6 && (
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search ${formatColumnLabel(option.column)}...`}
              className="h-8 text-xs"
            />
          )}

          <div className="max-h-52 overflow-y-auto space-y-1 pr-1">
            {filteredValues.length === 0 ? (
              <p className="py-2 text-center text-xs text-muted-foreground">No matching values</p>
            ) : (
              filteredValues.map((val) => {
                const checked = selectedValues.includes(val);
                return (
                  <button
                    key={val}
                    type="button"
                    disabled={disabled}
                    onClick={() => toggleValue(val)}
                    className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors disabled:opacity-60 ${
                      checked ? "bg-accent text-foreground font-medium" : "hover:bg-muted text-foreground"
                    }`}
                  >
                    <span
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                        checked
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-input bg-background"
                      }`}
                    >
                      {checked && <Check className="h-3 w-3" />}
                    </span>
                    <span className="truncate">{val}</span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function VisualPage({ themeMode, onChangeThemeMode }: VisualPageProps) {
  const { pushToast } = useToast();
  const [dashboard, setDashboard] = React.useState<VisualDashboardResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [dateFilter, setDateFilter] = React.useState<DateFilterSpec | null>(null);
  const [draftDateCol, setDraftDateCol] = React.useState("");
  const [draftStart, setDraftStart] = React.useState("");
  const [draftEnd, setDraftEnd] = React.useState("");
  const [slicers, setSlicers] = React.useState<Record<string, string[]>>({});
  // Commented out: custom chart builder feature is currently disabled
  // const [customCharts, setCustomCharts] = React.useState<CustomChartSpec[]>([]);
  // Tracks whether a dashboard is already on screen (read inside the memoized query callback).
  const hasDashboardRef = React.useRef(false);

  /* Commented out: Chart builder form
  const builderRef = React.useRef<HTMLDivElement | null>(null);
  const [builderType, setBuilderType] = React.useState<CustomChartType>("bar");
  const [builderX, setBuilderX] = React.useState("");
  const [builderY, setBuilderY] = React.useState("__count__");
  const [builderAgg, setBuilderAgg] = React.useState<AggFunc>("sum");
  const [builderLine, setBuilderLine] = React.useState("__count__");
  const [builderTitle, setBuilderTitle] = React.useState("");
  */

  // Chart image download
  const pageRef = React.useRef<HTMLDivElement | null>(null);
  const captureRef = React.useRef<HTMLDivElement | null>(null);
  const [capturing, setCapturing] = React.useState(false);

  /** Recalculate the dashboard. Returns false if the server rejected the request. */
  const runVisualQuery = React.useCallback(
    async (
      nextDateFilter: DateFilterSpec | null,
      nextSlicers: Record<string, string[]>,
      // nextCustomCharts: CustomChartSpec[] = [],
    ): Promise<boolean> => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetchVisualDashboard({
          dateFilter: nextDateFilter,
          slicers: nextSlicers,
          // customCharts: nextCustomCharts,
        });
        setDashboard(res);
        hasDashboardRef.current = true;
        if (!draftDateCol && res.date_filter_options.length > 0) {
          const first = res.date_filter_options[0];
          setDraftDateCol(first.column);
          if (!nextDateFilter) {
            setDraftStart(first.min_date);
            setDraftEnd(first.max_date);
          }
        }
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : "Please upload a dataset in the Workspace first to generate visuals.";
        if (hasDashboardRef.current) {
          pushToast("error", msg);
        } else {
          setError(msg);
        }
        return false;
      } finally {
        setLoading(false);
      }
      return true;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  React.useEffect(() => {
    void runVisualQuery(null, {});
  }, [runVisualQuery]);

  const handleDateColumnSelect = (colName: string) => {
    setDraftDateCol(colName);
    const opt = dashboard?.date_filter_options.find((o) => o.column === colName);
    if (opt) {
      setDraftStart(opt.min_date);
      setDraftEnd(opt.max_date);
    }
  };

  const applyDateFilter = () => {
    if (!draftDateCol) return;
    const nextFilter: DateFilterSpec = {
      column: draftDateCol,
      start_date: draftStart || null,
      end_date: draftEnd || null,
    };
    setDateFilter(nextFilter);
    void runVisualQuery(nextFilter, slicers);
  };

  const clearDateFilter = () => {
    setDateFilter(null);
    const opt =
      dashboard?.date_filter_options.find((o) => o.column === draftDateCol) ??
      dashboard?.date_filter_options[0];
    if (opt) {
      setDraftDateCol(opt.column);
      setDraftStart(opt.min_date);
      setDraftEnd(opt.max_date);
    }
    void runVisualQuery(null, slicers);
  };

  const updateSlicerValues = (col: string, nextValues: string[]) => {
    const nextSlicers = { ...slicers };
    if (nextValues.length === 0) {
      delete nextSlicers[col];
    } else {
      nextSlicers[col] = nextValues;
    }
    setSlicers(nextSlicers);
    void runVisualQuery(dateFilter, nextSlicers);
  };

  const clearAllSlicers = () => {
    setSlicers({});
    void runVisualQuery(dateFilter, {});
  };

  /* Commented out: custom chart builder handlers
  const builderUsesCount = builderY === "__count__";
  const builderIsCombo = builderType === "combo";

  const addCustomChart = async () => {
    if (!builderX) {
      pushToast("error", "Choose a column for the X axis / groups.");
      return;
    }
    if (builderIsCombo && builderLine === builderY) {
      pushToast("error", "Pick a different value for the line than for the columns.");
      return;
    }
    const spec: CustomChartSpec = {
      id: `custom_${Date.now()}`,
      chart_type: builderType,
      title: builderTitle.trim() || null,
      x_col: builderX,
      y_col: builderY,
      agg: builderUsesCount ? "count" : builderAgg,
      line_col: builderIsCombo ? builderLine : null,
      granularity: "auto",
    };
    const next = [...customCharts, spec];
    // Only keep the chart if the server could build it (e.g. a text column cannot be summed).
    if (await runVisualQuery(dateFilter, slicers, next)) {
      setCustomCharts(next);
      setBuilderTitle("");
      pushToast("success", "Chart added below.");
    }
  };

  const removeCustomChart = (id: string) => {
    const next = customCharts.filter((c) => c.id !== id);
    setCustomCharts(next);
    void runVisualQuery(dateFilter, slicers, next);
  };

  const scrollToBuilder = () => builderRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  */

  /** Save the KPI cards and charts (not the filters or buttons) as one PNG picture. */
  const downloadChartsImage = async () => {
    const node = captureRef.current;
    if (!node || !dashboard) return;
    setCapturing(true);
    try {
      // Wait two frames so the report heading and contact line are on screen before the picture.
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      const background = pageRef.current ? getComputedStyle(pageRef.current).backgroundColor : "#ffffff";
      const drawHeight = node.scrollHeight + 240; // spare room, trimmed below
      // Sharp on normal screens; very tall dashboards use 1x to stay under browser image limits.
      const pixelRatio = drawHeight * 2 > 15000 ? 1 : 2;
      const canvas = await toCanvas(node, {
        backgroundColor: background,
        pixelRatio,
        height: drawHeight,
        filter: (el) => !(el instanceof HTMLElement && el.dataset.captureHide === "true"),
      });
      const picture = finishPicture(canvas, 32 * pixelRatio, background, 0.24 * pixelRatio);
      const blob = await new Promise<Blob | null>((resolve) => picture.toBlob(resolve, "image/png"));
      if (!blob) throw new Error("empty image");
      const base = dashboard.filename.replace(/\.[^.]+$/, "") || "dataset";
      const filename = `${base}_charts_${new Date().toISOString().slice(0, 10)}.png`;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      pushToast("success", `Saved '${filename}'. Check your Downloads folder.`);
    } catch {
      pushToast("error", "Could not create the chart image. Please try again.");
    } finally {
      setCapturing(false);
    }
  };

  const kpiSection = dashboard?.charts.find((c) => c.chart_type === "kpi_cards");
  const visualCharts = dashboard?.charts.filter((c) => c.chart_type !== "kpi_cards") ?? [];
  const columnNames = React.useMemo(
    () => dashboard?.all_columns.map((c) => c.name) ?? [],
    [dashboard?.all_columns],
  );
  const autoSlicers = dashboard?.slicer_options.slice(0, 5) ?? [];
  const activeDateRangeOption = dashboard?.date_filter_options.find(
    (o) => o.column === draftDateCol,
  );
  const activeSlicerCount = Object.keys(slicers).length;
  const hasAnyFilter = Boolean(dashboard?.active_date_filter) || activeSlicerCount > 0;

  return (
    <div ref={pageRef} className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-30 border-b border-border bg-card/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-center gap-3">
            <Link to="/" className="flex items-center gap-2.5 font-semibold">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                <FileSpreadsheet className="h-5 w-5" />
              </span>
              <span className="text-base">DataClean Studio</span>
            </Link>
            <Badge variant="accent" className="px-2.5 py-1">
              <BarChart3 className="mr-1.5 h-3.5 w-3.5" />
              Visual Analytics
            </Badge>
            {dashboard && (
              <span className="text-sm text-muted-foreground">
                <strong className="text-foreground">{dashboard.filename}</strong> &bull;{" "}
                {dashboard.row_count.toLocaleString()}
                {hasAnyFilter &&
                  ` of ${dashboard.total_rows_unfiltered.toLocaleString()}`}{" "}
                rows &times; {dashboard.col_count} cols
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => void runVisualQuery(dateFilter, slicers)}
              disabled={loading}
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              Recalculate
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void downloadChartsImage()}
              disabled={!dashboard || loading || capturing}
              title="Save the KPI cards and charts as a PNG image"
            >
              {capturing ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageDown className="h-4 w-4" />}
              {capturing ? "Creating image…" : "Download"}
            </Button>
            <Link to="/workspace">
              <Button variant="primary" size="sm">
                <ArrowLeft className="h-4 w-4" />
                Back to Workspace
              </Button>
            </Link>
            <Link
              to="/help"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-card text-foreground hover:bg-muted"
              aria-label="Help documentation"
              title="Operations Help & Examples"
            >
              <HelpCircle className="h-4 w-4" />
            </Link>
            <ThemeSwitcher themeMode={themeMode} onChange={onChangeThemeMode} compact />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 space-y-7">
        {loading && !dashboard && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-28 animate-pulse rounded-xl bg-muted" />
              ))}
            </div>
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-96 animate-pulse rounded-xl bg-muted" />
              ))}
            </div>
          </div>
        )}

        {error && !dashboard && !loading && (
          <Card className="mx-auto max-w-lg p-8 text-center space-y-4">
            <h1 className="text-xl font-bold">No dataset available to visualize</h1>
            <p className="text-sm text-muted-foreground">{error}</p>
            <Link to="/workspace">
              <Button variant="primary">Go to Workspace</Button>
            </Link>
          </Card>
        )}

        {dashboard && (
          <>
            {/* Commented out: guidance banner prompting to customize/build custom charts
            {dashboard.guidance_message && (
              <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-primary/30 bg-accent/60 p-4 text-sm">
                <div className="flex items-start gap-2.5">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <p className="text-foreground">{dashboard.guidance_message}</p>
                </div>
                <Button variant="primary" size="sm" onClick={scrollToBuilder}>
                  <Plus className="h-4 w-4" />
                  Build a chart
                </Button>
              </div>
            )}
            */}

            {/* Auto Date Filter (shown whenever a date column exists) */}
            {dashboard.date_filter_options.length > 0 && (
              <Card className="p-4 sm:p-5">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div className="flex flex-wrap items-end gap-3">
                    <div className="flex items-center gap-2 self-center mr-1">
                      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent text-primary">
                        <Calendar className="h-4 w-4" />
                      </span>
                      <div>
                        <p className="text-sm font-semibold">Date Filter</p>
                        <p className="text-xs text-muted-foreground">
                          Updates all KPIs &amp; charts
                        </p>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label htmlFor="date-filter-col" className="text-xs font-semibold text-muted-foreground">
                        Date Column
                      </label>
                      <Select
                        id="date-filter-col"
                        value={draftDateCol}
                        onChange={(e) => handleDateColumnSelect(e.target.value)}
                        className="h-9 w-44 text-sm"
                      >
                        {dashboard.date_filter_options.map((opt) => (
                          <option key={opt.column} value={opt.column}>
                            {formatColumnLabel(opt.column)}
                          </option>
                        ))}
                      </Select>
                    </div>

                    <div className="space-y-1">
                      <label htmlFor="date-filter-start" className="text-xs font-semibold text-muted-foreground">
                        From Date
                      </label>
                      <Input
                        id="date-filter-start"
                        type="date"
                        min={activeDateRangeOption?.min_date}
                        max={activeDateRangeOption?.max_date}
                        value={draftStart}
                        onChange={(e) => setDraftStart(e.target.value)}
                        className="h-9 w-40 text-sm"
                      />
                    </div>

                    <div className="space-y-1">
                      <label htmlFor="date-filter-end" className="text-xs font-semibold text-muted-foreground">
                        To Date
                      </label>
                      <Input
                        id="date-filter-end"
                        type="date"
                        min={activeDateRangeOption?.min_date}
                        max={activeDateRangeOption?.max_date}
                        value={draftEnd}
                        onChange={(e) => setDraftEnd(e.target.value)}
                        className="h-9 w-40 text-sm"
                      />
                    </div>

                    <Button variant="primary" size="sm" onClick={applyDateFilter} disabled={loading}>
                      Apply Date Filter
                    </Button>
                    {dateFilter && (
                      <Button variant="outline" size="sm" onClick={clearDateFilter} disabled={loading}>
                        Reset Dates
                      </Button>
                    )}
                  </div>

                  <div className="text-xs text-muted-foreground">
                    {dateFilter ? (
                      <Badge variant="accent">
                        Showing {dashboard.row_count.toLocaleString()} of{" "}
                        {dashboard.total_rows_unfiltered.toLocaleString()} rows
                      </Badge>
                    ) : (
                      <span>
                        Range: {activeDateRangeOption?.min_date} to {activeDateRangeOption?.max_date}
                      </span>
                    )}
                  </div>
                </div>
              </Card>
            )}

            {/* Auto-Generated Column Slicers */}
            {autoSlicers.length > 0 && (
              <Card className="p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent text-primary">
                      <Filter className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-sm font-semibold">Auto-Generated Slicers</p>
                      <p className="text-xs text-muted-foreground">
                        Filter all KPIs &amp; charts by detected categories
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {loading && (
                      <Badge variant="accent" className="gap-1.5">
                        <Loader2 className="h-3 w-3 animate-spin" />
                        Updating&hellip;
                      </Badge>
                    )}
                    {activeSlicerCount > 0 && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={clearAllSlicers}
                        disabled={loading}
                      >
                        Clear Slicers ({activeSlicerCount})
                      </Button>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  {autoSlicers.map((opt) => (
                    <AutoSlicerControl
                      key={opt.column}
                      option={opt}
                      selectedValues={slicers[opt.column] ?? []}
                      onChange={(vals) => updateSlicerValues(opt.column, vals)}
                      disabled={loading}
                    />
                  ))}
                </div>
              </Card>
            )}

            {/* Everything inside this block is saved by "Download". */}
            <div ref={captureRef} className="space-y-7 bg-background">
            {capturing && (
              <div className="flex flex-wrap items-end justify-between gap-2 border-b border-border pb-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-primary">DataClean Studio • Chart report</p>
                  <p className="text-lg font-bold text-foreground">{dashboard.filename}</p>
                </div>
                <p className="text-sm text-muted-foreground">
                  {dashboard.row_count.toLocaleString()}
                  {hasAnyFilter && ` of ${dashboard.total_rows_unfiltered.toLocaleString()}`} rows
                  {dashboard.active_date_filter &&
                    ` • ${formatColumnLabel(dashboard.active_date_filter.column)}: ${dashboard.active_date_filter.start_date ?? "…"} to ${dashboard.active_date_filter.end_date ?? "…"}`}
                  {Object.entries(dashboard.active_slicers).map(([col, vals]) => ` • ${formatColumnLabel(col)}: ${vals.join(", ")}`).join("")}
                  {` • ${new Date().toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}`}
                </p>
              </div>
            )}

            {/* Auto-Generated KPI Cards */}
            {kpiSection && (
              <section aria-label="Key Performance Indicators" className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h1 className="text-2xl font-bold tracking-tight">{kpiSection.title}</h1>
                    <p className="text-sm text-muted-foreground">{kpiSection.subtitle}</p>
                  </div>
                  <Badge variant="neutral">{visualCharts.length} chart(s)</Badge>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-[repeat(auto-fit,minmax(185px,1fr))]">
                  {kpiSection.kpis.map((kpi) => (
                    <Card key={kpi.id} className="p-5 flex flex-col justify-between space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wide leading-tight text-muted-foreground">
                          {formatDisplayLabel(kpi.title, columnNames)}
                        </span>
                        {kpi.badge && (
                          <Badge variant="accent" className="shrink-0">
                            {kpi.badge}
                          </Badge>
                        )}
                      </div>
                      <p
                        className="text-2xl font-bold tracking-tight text-foreground truncate"
                        title={kpi.value}
                      >
                        {kpi.value}
                      </p>
                      {kpi.is_mixed_currency && kpi.currencies_found && kpi.currencies_found.length > 1 && (
                        <span
                          className="inline-flex w-fit items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 dark:bg-amber-900/40 dark:text-amber-300"
                          title={`Detected: ${kpi.currencies_found.join(", ")}`}
                        >
                          Mixed ({kpi.currencies_found.join("/")}) &middot; Quick Clean to standardize
                        </span>
                      )}
                      <p className="text-xs text-muted-foreground leading-snug">{kpi.subtitle}</p>
                    </Card>
                  ))}
                </div>
              </section>
            )}

            {/* Auto-Generated Charts Grid */}
            <section
              aria-label="Generated charts"
              className="grid grid-cols-1 gap-6 lg:grid-cols-2"
            >
              {visualCharts.map((chart, chartIndex) => (
                <Card key={chart.id} className="p-6 flex flex-col justify-between space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-semibold text-foreground">{formatDisplayLabel(chart.title, columnNames)}</h2>
                      <p className="text-sm text-muted-foreground">{formatDisplayLabel(chart.subtitle, columnNames)}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Badge variant="accent">
                        {CHART_TYPE_LABELS[chart.chart_type] || chart.chart_type}
                      </Badge>
                      {/* Commented out: remove custom chart button
                      {chart.config.is_custom && (
                        <Button
                          data-capture-hide="true"
                          variant="ghost"
                          size="icon"
                          onClick={() => removeCustomChart(chart.id)}
                          aria-label={`Remove chart ${chart.title}`}
                          title="Remove this chart"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                      */}
                    </div>
                  </div>

                  <div className="w-full pt-1">
                    <ChartBody chart={chart} chartIndex={chartIndex} columnNames={columnNames} />
                  </div>

                  <div className="space-y-2 border-t border-border pt-3 text-xs">
                    <div className="flex items-start gap-2 rounded-lg bg-accent/60 p-2.5 text-foreground">
                      <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                      <span className="text-sm leading-snug">{chart.insight}</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-muted-foreground font-mono">
                      <Calculator className="h-3.5 w-3.5 shrink-0" />
                      <span>{chart.formula_note}</span>
                    </div>
                  </div>
                </Card>
              ))}
            </section>

            {capturing && <BusinessInsightsCard asLink={false} />}
            </div>

            {visualCharts.length === 0 && (
              <Card className="p-6 text-center space-y-2">
                <p className="text-base font-semibold text-foreground">
                  No automatic charts for these columns
                </p>
                <p className="text-sm text-muted-foreground">
                  Rename columns in the Workspace (e.g. Date, Category, Price, Quantity) and click Recalculate.
                </p>
              </Card>
            )}

            {/* Commented out: Build-your-own chart / add more charts feature
            <div ref={builderRef} className="scroll-mt-24">
              <Card className="p-5 space-y-4">
                <div className="flex items-center gap-2">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent text-primary">
                    <Plus className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold">Build your own chart</p>
                    <p className="text-xs text-muted-foreground">
                      Pick a chart type and columns. Your charts follow the date filter and slicers above.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
                  <div className="space-y-1">
                    <label htmlFor="builder-type" className="text-xs font-semibold text-muted-foreground">
                      Chart type
                    </label>
                    <Select
                      id="builder-type"
                      value={builderType}
                      onChange={(e) => setBuilderType(e.target.value as CustomChartType)}
                      className="h-9 text-sm"
                    >
                      {BUILDER_CHART_TYPES.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label}
                        </option>
                      ))}
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="builder-x" className="text-xs font-semibold text-muted-foreground">
                      {builderType === "line" || builderIsCombo ? "Date or group by" : "Group by"}
                    </label>
                    <Select
                      id="builder-x"
                      value={builderX}
                      onChange={(e) => setBuilderX(e.target.value)}
                      className="h-9 text-sm"
                    >
                      <option value="">Choose a column…</option>
                      {dashboard.all_columns.map((c) => (
                        <option key={c.name} value={c.name}>
                          {c.name} ({c.role})
                        </option>
                      ))}
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="builder-y" className="text-xs font-semibold text-muted-foreground">
                      {builderIsCombo ? "Column value" : "Value"}
                    </label>
                    <Select
                      id="builder-y"
                      value={builderY}
                      onChange={(e) => setBuilderY(e.target.value)}
                      className="h-9 text-sm"
                    >
                      <option value="__count__">Number of rows</option>
                      {dashboard.all_columns
                        .filter((c) => c.role === "measure")
                        .map((c) => (
                          <option key={c.name} value={c.name}>
                            {c.name}
                          </option>
                        ))}
                    </Select>
                  </div>

                  {!builderUsesCount && (
                    <div className="space-y-1">
                      <label htmlFor="builder-agg" className="text-xs font-semibold text-muted-foreground">
                        Calculation
                      </label>
                      <Select
                        id="builder-agg"
                        value={builderAgg}
                        onChange={(e) => setBuilderAgg(e.target.value as AggFunc)}
                        className="h-9 text-sm"
                      >
                        {BUILDER_AGGS.map((a) => (
                          <option key={a.value} value={a.value}>
                            {a.label}
                          </option>
                        ))}
                      </Select>
                    </div>
                  )}

                  {builderIsCombo && (
                    <div className="space-y-1">
                      <label htmlFor="builder-line" className="text-xs font-semibold text-muted-foreground">
                        Line value
                      </label>
                      <Select
                        id="builder-line"
                        value={builderLine}
                        onChange={(e) => setBuilderLine(e.target.value)}
                        className="h-9 text-sm"
                      >
                        <option value="__count__">Number of rows</option>
                        {dashboard.all_columns
                          .filter((c) => c.role === "measure")
                          .map((c) => (
                            <option key={c.name} value={c.name}>
                              {c.name}
                            </option>
                          ))}
                      </Select>
                    </div>
                  )}

                  <div className="space-y-1">
                    <label htmlFor="builder-title" className="text-xs font-semibold text-muted-foreground">
                      Title (optional)
                    </label>
                    <Input
                      id="builder-title"
                      value={builderTitle}
                      onChange={(e) => setBuilderTitle(e.target.value)}
                      placeholder="e.g. Sales by City"
                      className="h-9 text-sm"
                    />
                  </div>
                </div>

                <div className="flex justify-end">
                  <Button variant="primary" size="sm" onClick={() => void addCustomChart()} disabled={loading}>
                    <Plus className="h-4 w-4" />
                    Add chart
                  </Button>
                </div>
              </Card>
            </div>
            */}

            <BusinessInsightsCard asLink />
          </>
        )}
      </main>
    </div>
  );
}
