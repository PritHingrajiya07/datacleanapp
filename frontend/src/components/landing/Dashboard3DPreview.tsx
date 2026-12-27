import { BarChart3, Filter, Settings } from "lucide-react";
import * as React from "react";

import { Badge } from "@/components/ui/primitives";

type RegionKey = "All" | "Mumbai" | "New York" | "London";

interface DashboardDataset {
  revenue: string;
  orders: string;
  bars: Array<{ label: string; value: number; display: string; color: string; top: string; side: string }>;
  pie: Array<{ label: string; pct: number; color: string; rim: string }>;
}

const REGION_DATA: Record<RegionKey, DashboardDataset> = {
  All: {
    revenue: "$48,920",
    orders: "1,240",
    bars: [
      { label: "Laptop", value: 90, display: "$21k", color: "#4f46e5", top: "#6366f1", side: "#3730a3" },
      { label: "Phone", value: 68, display: "$15k", color: "#0ea5e9", top: "#38bdf8", side: "#0369a1" },
      { label: "Tablet", value: 48, display: "$8k", color: "#10b981", top: "#34d399", side: "#047857" },
      { label: "Audio", value: 34, display: "$5k", color: "#f59e0b", top: "#fbbf24", side: "#b45309" },
    ],
    pie: [
      { label: "Laptop", pct: 44, color: "#4f46e5", rim: "#3730a3" },
      { label: "Phone", pct: 30, color: "#0ea5e9", rim: "#0369a1" },
      { label: "Tablet", pct: 16, color: "#10b981", rim: "#047857" },
      { label: "Audio", pct: 10, color: "#f59e0b", rim: "#b45309" },
    ],
  },
  Mumbai: {
    revenue: "$19,400",
    orders: "510",
    bars: [
      { label: "Laptop", value: 86, display: "$9k", color: "#4f46e5", top: "#6366f1", side: "#3730a3" },
      { label: "Phone", value: 74, display: "$6k", color: "#0ea5e9", top: "#38bdf8", side: "#0369a1" },
      { label: "Tablet", value: 40, display: "$2.8k", color: "#10b981", top: "#34d399", side: "#047857" },
      { label: "Audio", value: 28, display: "$1.6k", color: "#f59e0b", top: "#fbbf24", side: "#b45309" },
    ],
    pie: [
      { label: "Laptop", pct: 46, color: "#4f46e5", rim: "#3730a3" },
      { label: "Phone", pct: 32, color: "#0ea5e9", rim: "#0369a1" },
      { label: "Tablet", pct: 14, color: "#10b981", rim: "#047857" },
      { label: "Audio", pct: 8, color: "#f59e0b", rim: "#b45309" },
    ],
  },
  "New York": {
    revenue: "$17,850",
    orders: "430",
    bars: [
      { label: "Laptop", value: 82, display: "$8k", color: "#4f46e5", top: "#6366f1", side: "#3730a3" },
      { label: "Phone", value: 58, display: "$5k", color: "#0ea5e9", top: "#38bdf8", side: "#0369a1" },
      { label: "Tablet", value: 52, display: "$3.1k", color: "#10b981", top: "#34d399", side: "#047857" },
      { label: "Audio", value: 36, display: "$1.7k", color: "#f59e0b", top: "#fbbf24", side: "#b45309" },
    ],
    pie: [
      { label: "Laptop", pct: 45, color: "#4f46e5", rim: "#3730a3" },
      { label: "Phone", pct: 28, color: "#0ea5e9", rim: "#0369a1" },
      { label: "Tablet", pct: 18, color: "#10b981", rim: "#047857" },
      { label: "Audio", pct: 9, color: "#f59e0b", rim: "#b45309" },
    ],
  },
  London: {
    revenue: "$11,670",
    orders: "300",
    bars: [
      { label: "Laptop", value: 64, display: "$4k", color: "#4f46e5", top: "#6366f1", side: "#3730a3" },
      { label: "Phone", value: 78, display: "$4.2k", color: "#0ea5e9", top: "#38bdf8", side: "#0369a1" },
      { label: "Tablet", value: 44, display: "$2.1k", color: "#10b981", top: "#34d399", side: "#047857" },
      { label: "Audio", value: 32, display: "$1.3k", color: "#f59e0b", top: "#fbbf24", side: "#b45309" },
    ],
    pie: [
      { label: "Laptop", pct: 34, color: "#4f46e5", rim: "#3730a3" },
      { label: "Phone", pct: 36, color: "#0ea5e9", rim: "#0369a1" },
      { label: "Tablet", pct: 18, color: "#10b981", rim: "#047857" },
      { label: "Audio", pct: 12, color: "#f59e0b", rim: "#b45309" },
    ],
  },
};

function buildPieSlices3D(slices: DashboardDataset["pie"]) {
  const cx = 92;
  const cy = 54;
  const rx = 64;
  const ry = 34;
  const depth = 15;

  let startDeg = 0;
  const results: Array<{
    label: string;
    pct: number;
    color: string;
    rim: string;
    topPath: string;
    rimPath: string | null;
  }> = [];

  for (const s of slices) {
    const sweep = (s.pct / 100) * 360;
    const endDeg = startDeg + sweep;
    const a0 = (startDeg * Math.PI) / 180;
    const a1 = (endDeg * Math.PI) / 180;

    const x0 = cx + rx * Math.cos(a0);
    const y0 = cy + ry * Math.sin(a0);
    const x1 = cx + rx * Math.cos(a1);
    const y1 = cy + ry * Math.sin(a1);
    const largeArc = sweep > 180 ? 1 : 0;

    const topPath = `M ${cx} ${cy} L ${x0.toFixed(1)} ${y0.toFixed(1)} A ${rx} ${ry} 0 ${largeArc} 1 ${x1.toFixed(1)} ${y1.toFixed(1)} Z`;

    // Extruded bottom rim only on front-facing arc [0..180 deg]
    const visStart = Math.max(startDeg, 0);
    const visEnd = Math.min(endDeg, 180);
    let rimPath: string | null = null;
    if (visEnd > visStart) {
      const va0 = (visStart * Math.PI) / 180;
      const va1 = (visEnd * Math.PI) / 180;
      const vx0 = cx + rx * Math.cos(va0);
      const vy0 = cy + ry * Math.sin(va0);
      const vx1 = cx + rx * Math.cos(va1);
      const vy1 = cy + ry * Math.sin(va1);
      const vLarge = visEnd - visStart > 180 ? 1 : 0;
      rimPath = [
        `M ${vx0.toFixed(1)} ${vy0.toFixed(1)}`,
        `A ${rx} ${ry} 0 ${vLarge} 1 ${vx1.toFixed(1)} ${vy1.toFixed(1)}`,
        `L ${vx1.toFixed(1)} ${(vy1 + depth).toFixed(1)}`,
        `A ${rx} ${ry} 0 ${vLarge} 0 ${vx0.toFixed(1)} ${(vy0 + depth).toFixed(1)}`,
        "Z",
      ].join(" ");
    }

    results.push({ label: s.label, pct: s.pct, color: s.color, rim: s.rim, topPath, rimPath });
    startDeg = endDeg;
  }
  return results;
}

export function Dashboard3DPreview() {
  const [region, setRegion] = React.useState<RegionKey>("All");
  const current = REGION_DATA[region];
  const pieSlices = React.useMemo(() => buildPieSlices3D(current.pie), [current.pie]);

  return (
    <div className="relative">
      {/* Subtle 3D layered card depth behind dashboard */}
      <div
        aria-hidden="true"
        className="absolute inset-x-3 -bottom-3 top-3 rounded-2xl border border-primary/20 bg-primary/[0.05] dark:bg-primary/[0.08]"
      />

      <div className="relative rounded-2xl border border-border bg-card p-5 sm:p-6 shadow-xl space-y-4">
        {/* Top bar + 1 Interactive Slicer */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-sm">
              <BarChart3 className="h-4 w-4" />
            </span>
            <div>
              <p className="text-sm font-semibold text-foreground leading-tight">
                3D Visual Dashboard
              </p>
              <p className="text-[11px] text-muted-foreground">Click slicer to filter visuals</p>
            </div>
          </div>

          {/* 1 Slicer Control */}
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-border bg-muted/40 p-1">
            <span className="inline-flex items-center gap-1 px-2 text-[11px] font-semibold text-muted-foreground">
              <Filter className="h-3 w-3 text-primary" />
              City:
            </span>
            {(["All", "Mumbai", "New York", "London"] as RegionKey[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setRegion(key)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-all ${
                  region === key
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {key}
              </button>
            ))}
          </div>
        </div>

        {/* 2 3D KPI Cards */}
        <div className="grid grid-cols-2 gap-3.5">
          {[
            { title: "Total Revenue", value: current.revenue, badge: "Sum" },
            { title: "Total Orders", value: current.orders, badge: "Count" },
          ].map((kpi) => (
            <div
              key={kpi.title}
              className="rounded-xl border border-border bg-background p-3.5 shadow-[0_6px_0_0_hsl(var(--muted)),0_10px_18px_-6px_rgba(15,23,42,0.12)] dark:shadow-[0_6px_0_0_hsl(var(--muted))]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {kpi.title}
                </span>
                <Badge variant="accent">{kpi.badge}</Badge>
              </div>
              <p className="mt-1.5 text-2xl font-bold tracking-tight text-foreground">
                {kpi.value}
              </p>
            </div>
          ))}
        </div>

        {/* 1 3D Extruded Bar Chart + 1 3D Tilted Pie Chart */}
        <div className="grid grid-cols-1 gap-4 pt-1 sm:grid-cols-2">
          {/* 3D Bar Chart */}
          <div className="rounded-xl border border-border bg-background p-4 shadow-[0_6px_0_0_hsl(var(--muted))]">
            <div className="flex items-center justify-between text-xs font-semibold text-foreground mb-2">
              <span>Revenue by Product</span>
              <span className="inline-flex items-center gap-1 text-[11px] font-normal text-muted-foreground">
                <Settings className="h-3 w-3" /> 3D Bar
              </span>
            </div>

            <svg viewBox="0 0 220 132" className="w-full h-36 overflow-visible">
              {/* 3D isometric floor */}
              <polygon
                points="14,110 34,98 212,98 192,110"
                fill="hsl(var(--muted))"
                fillOpacity="0.65"
              />
              {current.bars.map((bar, idx) => {
                const barH = Math.round((bar.value / 100) * 74);
                const x = 28 + idx * 44;
                const y = 104 - barH;
                const w = 24;
                const dx = 10;
                const dy = 7;
                return (
                  <g key={bar.label}>
                    {/* Value label */}
                    <text
                      x={x + w / 2 + 4}
                      y={y - dy - 4}
                      textAnchor="middle"
                      fontSize="9.5"
                      fontWeight="600"
                      fill="hsl(var(--foreground))"
                    >
                      {bar.display}
                    </text>
                    {/* Front face */}
                    <rect x={x} y={y} width={w} height={barH} fill={bar.color} rx="1" />
                    {/* Top 3D face */}
                    <polygon
                      points={`${x},${y} ${x + dx},${y - dy} ${x + w + dx},${y - dy} ${x + w},${y}`}
                      fill={bar.top}
                    />
                    {/* Right 3D face */}
                    <polygon
                      points={`${x + w},${y} ${x + w + dx},${y - dy} ${x + w + dx},${y + barH - dy} ${x + w},${y + barH}`}
                      fill={bar.side}
                    />
                    {/* X label */}
                    <text
                      x={x + w / 2}
                      y={124}
                      textAnchor="middle"
                      fontSize="10"
                      fill="hsl(var(--muted-foreground))"
                    >
                      {bar.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* 3D Pie Chart */}
          <div className="rounded-xl border border-border bg-background p-4 shadow-[0_6px_0_0_hsl(var(--muted))]">
            <div className="flex items-center justify-between text-xs font-semibold text-foreground mb-2">
              <span>Product Share</span>
              <span className="inline-flex items-center gap-1 text-[11px] font-normal text-muted-foreground">
                <Settings className="h-3 w-3" /> 3D Pie
              </span>
            </div>

            <svg viewBox="0 0 184 114" className="w-full h-28">
              {/* Soft 3D base shadow */}
              <ellipse cx="94" cy="74" rx="64" ry="30" fill="hsl(var(--muted))" fillOpacity="0.6" />
              {/* Extruded 3D side rims */}
              {pieSlices.map(
                (sl) =>
                  sl.rimPath && <path key={`${sl.label}-rim`} d={sl.rimPath} fill={sl.rim} />,
              )}
              {/* Top pie faces */}
              {pieSlices.map((sl) => (
                <path
                  key={`${sl.label}-top`}
                  d={sl.topPath}
                  fill={sl.color}
                  stroke="hsl(var(--card))"
                  strokeWidth="1.2"
                />
              ))}
            </svg>

            <div className="mt-1 grid grid-cols-2 gap-x-2 gap-y-1 text-[11px]">
              {current.pie.map((p) => (
                <div key={p.label} className="flex items-center gap-1.5 text-muted-foreground">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: p.color }}
                  />
                  <span className="truncate">
                    {p.label} ({p.pct}%)
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
