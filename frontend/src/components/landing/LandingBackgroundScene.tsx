import * as React from "react";

function Bg3DBarCluster({ className }: { className?: string }) {
  const bars = [
    { x: 24, h: 48, front: "#0ea5e9", top: "#38bdf8", side: "#0369a1" },
    { x: 60, h: 86, front: "#4f46e5", top: "#818cf8", side: "#3730a3" },
    { x: 96, h: 64, front: "#10b981", top: "#34d399", side: "#047857" },
    { x: 132, h: 100, front: "#8b5cf6", top: "#c4b5fd", side: "#5b21b6" },
    { x: 168, h: 58, front: "#f59e0b", top: "#fcd34d", side: "#b45309" },
  ];

  return (
    <svg viewBox="0 0 230 165" className={className} aria-hidden="true">
      {/* Sketch axes & grid lines */}
      <g stroke="hsl(var(--primary))" strokeOpacity="0.35" strokeWidth="1" strokeDasharray="3 3" fill="none">
        <path d="M18 32 H206 M18 62 H206 M18 92 H206" />
        <path d="M18 22 V136" strokeDasharray="none" />
      </g>
      <polygon
        points="14,138 44,116 218,116 188,138"
        fill="hsl(var(--primary))"
        fillOpacity="0.14"
        stroke="hsl(var(--primary))"
        strokeOpacity="0.35"
        strokeWidth="1.1"
      />
      {bars.map((b) => {
        const y = 128 - b.h;
        return (
          <g key={b.x}>
            <rect x={b.x} y={y} width={22} height={b.h} rx="1" fill={b.front} fillOpacity="0.9" />
            <polygon
              points={`${b.x},${y} ${b.x + 10},${y - 8} ${b.x + 32},${y - 8} ${b.x + 22},${y}`}
              fill={b.top}
              fillOpacity="0.95"
            />
            <polygon
              points={`${b.x + 22},${y} ${b.x + 32},${y - 8} ${b.x + 32},${y + b.h - 8} ${b.x + 22},${y + b.h}`}
              fill={b.side}
              fillOpacity="0.9"
            />
            {/* Sketch wireframe highlight */}
            <path
              d={`M${b.x} ${y} H${b.x + 22} L${b.x + 32} ${y - 8}`}
              fill="none"
              stroke="#ffffff"
              strokeOpacity="0.45"
              strokeWidth="0.9"
            />
          </g>
        );
      })}
    </svg>
  );
}

function Bg3DRibbonTrend({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 260 155" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="bgRibbonFill2" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#6366f1" stopOpacity="0.42" />
          <stop offset="55%" stopColor="#0ea5e9" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#10b981" stopOpacity="0.08" />
        </linearGradient>
      </defs>
      {/* Sketch axis frame */}
      <g stroke="hsl(var(--primary))" strokeOpacity="0.32" strokeWidth="1" fill="none">
        <path d="M22 24 V120 H238" />
        <path d="M22 52 H234 M22 84 H234" strokeDasharray="4 4" />
      </g>
      <polygon
        points="18,124 44,106 244,106 218,124"
        fill="hsl(var(--primary))"
        fillOpacity="0.1"
        stroke="hsl(var(--primary))"
        strokeOpacity="0.28"
        strokeWidth="1"
      />
      <polygon
        points="28,104 72,74 120,86 168,38 218,48 218,116 168,116 120,116 72,116 28,116"
        fill="url(#bgRibbonFill2)"
      />
      <polygon
        points="28,104 72,74 120,86 168,38 218,48 230,38 180,28 132,76 84,64 40,94"
        fill="#6366f1"
        fillOpacity="0.8"
      />
      <path
        d="M28 104 L72 74 L120 86 L168 38 L218 48"
        fill="none"
        stroke="#38bdf8"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="72" cy="74" r="5" fill="#0ea5e9" stroke="#fff" strokeWidth="1.2" />
      <circle cx="120" cy="86" r="4.5" fill="#f59e0b" stroke="#fff" strokeWidth="1.2" />
      <circle cx="168" cy="38" r="6" fill="#4f46e5" stroke="#fff" strokeWidth="1.3" />
      <circle cx="218" cy="48" r="5" fill="#10b981" stroke="#fff" strokeWidth="1.2" />
    </svg>
  );
}

function Bg3DDonut({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 220 155" className={className} aria-hidden="true">
      {/* Sketch orbit ring */}
      <ellipse
        cx="110"
        cy="72"
        rx="82"
        ry="40"
        fill="none"
        stroke="hsl(var(--primary))"
        strokeOpacity="0.28"
        strokeWidth="1"
        strokeDasharray="4 4"
      />
      <ellipse cx="110" cy="100" rx="68" ry="30" fill="hsl(var(--primary))" fillOpacity="0.12" />
      <ellipse
        cx="110"
        cy="82"
        rx="62"
        ry="31"
        fill="none"
        stroke="#3730a3"
        strokeWidth="18"
        strokeOpacity="0.78"
      />
      <ellipse
        cx="110"
        cy="68"
        rx="62"
        ry="31"
        fill="none"
        stroke="#4f46e5"
        strokeWidth="18"
        strokeDasharray="128 300"
        strokeLinecap="round"
      />
      <ellipse
        cx="110"
        cy="68"
        rx="62"
        ry="31"
        fill="none"
        stroke="#0ea5e9"
        strokeWidth="18"
        strokeDasharray="88 300"
        strokeDashoffset="-134"
        strokeLinecap="round"
      />
      <ellipse
        cx="110"
        cy="68"
        rx="62"
        ry="31"
        fill="none"
        stroke="#10b981"
        strokeWidth="18"
        strokeDasharray="56 300"
        strokeDashoffset="-228"
        strokeLinecap="round"
      />
      <ellipse
        cx="110"
        cy="68"
        rx="62"
        ry="31"
        fill="none"
        stroke="#f59e0b"
        strokeWidth="18"
        strokeDasharray="30 300"
        strokeDashoffset="-290"
        strokeLinecap="round"
      />
    </svg>
  );
}

function Bg3DStackedBlocks({ className }: { className?: string }) {
  const cubes = [
    { x: 26, y: 78, w: 42, h: 34, f: "#f59e0b", t: "#fcd34d", s: "#b45309" },
    { x: 78, y: 58, w: 42, h: 54, f: "#4f46e5", t: "#818cf8", s: "#3730a3" },
    { x: 130, y: 40, w: 42, h: 72, f: "#0ea5e9", t: "#38bdf8", s: "#0369a1" },
    { x: 182, y: 24, w: 42, h: 88, f: "#10b981", t: "#34d399", s: "#047857" },
  ];

  return (
    <svg viewBox="0 0 250 145" className={className} aria-hidden="true">
      <path
        d="M16 118 L236 118 M26 78 L182 24"
        stroke="hsl(var(--primary))"
        strokeOpacity="0.3"
        strokeWidth="1.1"
        strokeDasharray="4 4"
        fill="none"
      />
      {cubes.map((c, idx) => (
        <g key={idx}>
          <rect x={c.x} y={c.y} width={c.w} height={c.h} rx="2" fill={c.f} fillOpacity="0.86" />
          <polygon
            points={`${c.x},${c.y} ${c.x + 11},${c.y - 8} ${c.x + c.w + 11},${c.y - 8} ${c.x + c.w},${c.y}`}
            fill={c.t}
            fillOpacity="0.95"
          />
          <polygon
            points={`${c.x + c.w},${c.y} ${c.x + c.w + 11},${c.y - 8} ${c.x + c.w + 11},${c.y + c.h - 8} ${c.x + c.w},${c.y + c.h}`}
            fill={c.s}
            fillOpacity="0.9"
          />
        </g>
      ))}
    </svg>
  );
}

function Bg3DPie({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 230 145" className={className} aria-hidden="true">
      <g stroke="hsl(var(--primary))" strokeOpacity="0.32" strokeWidth="1" fill="none">
        <path d="M56 38 L34 22 H14 M172 44 L196 28 H216" strokeDasharray="3 3" />
      </g>
      <ellipse cx="115" cy="90" rx="68" ry="29" fill="hsl(var(--primary))" fillOpacity="0.12" />
      <path d="M47,66 A68,30 0 0,0 147,93 L147,109 A68,30 0 0,1 47,82 Z" fill="#0369a1" fillOpacity="0.88" />
      <path d="M147,93 A68,30 0 0,0 183,66 L183,82 A68,30 0 0,1 147,109 Z" fill="#047857" fillOpacity="0.88" />
      <path d="M115,66 L183,66 A68,30 0 0,0 79,40 Z" fill="#4f46e5" fillOpacity="0.9" />
      <path d="M115,66 L79,40 A68,30 0 0,0 47,66 Z" fill="#f59e0b" fillOpacity="0.9" />
      <path d="M115,66 L47,66 A68,30 0 0,0 147,93 Z" fill="#0ea5e9" fillOpacity="0.9" />
      <path d="M115,66 L147,93 A68,30 0 0,0 183,66 Z" fill="#10b981" fillOpacity="0.9" />
    </svg>
  );
}

function Bg3DFunnel({ className }: { className?: string }) {
  const tiers = [
    { y: 18, wTop: 162, wBot: 126, c: "#4f46e5", cap: "#818cf8" },
    { y: 48, wTop: 122, wBot: 88, c: "#0ea5e9", cap: "#38bdf8" },
    { y: 78, wTop: 84, wBot: 54, c: "#10b981", cap: "#34d399" },
    { y: 108, wTop: 50, wBot: 30, c: "#f59e0b", cap: "#fcd34d" },
  ];

  return (
    <svg viewBox="0 0 230 150" className={className} aria-hidden="true">
      <path
        d="M20 18 L92 136 M210 18 L138 136"
        stroke="hsl(var(--primary))"
        strokeOpacity="0.28"
        strokeWidth="1"
        strokeDasharray="4 4"
        fill="none"
      />
      {tiers.map((t, i) => {
        const x1 = 115 - t.wTop / 2;
        const x2 = 115 + t.wTop / 2;
        const x3 = 115 + t.wBot / 2;
        const x4 = 115 - t.wBot / 2;
        return (
          <g key={i}>
            <polygon points={`${x1},${t.y} ${x2},${t.y} ${x3},${t.y + 23} ${x4},${t.y + 23}`} fill={t.c} fillOpacity="0.88" />
            <ellipse cx="115" cy={t.y} rx={t.wTop / 2} ry="7" fill={t.cap} fillOpacity="0.92" />
            <ellipse cx="115" cy={t.y + 23} rx={t.wBot / 2} ry="5.5" fill={t.c} fillOpacity="0.92" />
          </g>
        );
      })}
    </svg>
  );
}

function Bg3DTreemap({ className }: { className?: string }) {
  const tiles = [
    { x: 18, y: 20, w: 96, h: 86, c: "#4f46e5", t: "#818cf8", s: "#3730a3" },
    { x: 122, y: 20, w: 84, h: 44, c: "#0ea5e9", t: "#38bdf8", s: "#0369a1" },
    { x: 122, y: 72, w: 46, h: 34, c: "#10b981", t: "#34d399", s: "#047857" },
    { x: 176, y: 72, w: 30, h: 34, c: "#ec4899", t: "#f472b6", s: "#be185d" },
  ];

  return (
    <svg viewBox="0 0 230 130" className={className} aria-hidden="true">
      <rect
        x="12"
        y="12"
        width="206"
        height="104"
        rx="4"
        fill="none"
        stroke="hsl(var(--primary))"
        strokeOpacity="0.26"
        strokeDasharray="4 4"
      />
      {tiles.map((b, i) => (
        <g key={i}>
          <rect x={b.x} y={b.y} width={b.w} height={b.h} rx="2" fill={b.c} fillOpacity="0.88" />
          <polygon
            points={`${b.x},${b.y} ${b.x + 7},${b.y - 6} ${b.x + b.w + 7},${b.y - 6} ${b.x + b.w},${b.y}`}
            fill={b.t}
            fillOpacity="0.94"
          />
          <polygon
            points={`${b.x + b.w},${b.y} ${b.x + b.w + 7},${b.y - 6} ${b.x + b.w + 7},${b.y + b.h - 6} ${b.x + b.w},${b.y + b.h}`}
            fill={b.s}
            fillOpacity="0.9"
          />
        </g>
      ))}
    </svg>
  );
}

function Bg3DHorizontalBars({ className }: { className?: string }) {
  const rows = [
    {
      y: 20,
      segs: [
        { w: 62, c: "#4f46e5", t: "#818cf8", s: "#3730a3" },
        { w: 50, c: "#0ea5e9", t: "#38bdf8", s: "#0369a1" },
        { w: 40, c: "#10b981", t: "#34d399", s: "#047857" },
      ],
    },
    {
      y: 52,
      segs: [
        { w: 78, c: "#ec4899", t: "#f472b6", s: "#be185d" },
        { w: 42, c: "#f59e0b", t: "#fcd34d", s: "#b45309" },
        { w: 52, c: "#10b981", t: "#34d399", s: "#047857" },
      ],
    },
    {
      y: 84,
      segs: [
        { w: 50, c: "#8b5cf6", t: "#c4b5fd", s: "#5b21b6" },
        { w: 58, c: "#0ea5e9", t: "#38bdf8", s: "#0369a1" },
        { w: 32, c: "#f59e0b", t: "#fcd34d", s: "#b45309" },
      ],
    },
  ];

  return (
    <svg viewBox="0 0 230 130" className={className} aria-hidden="true">
      <line x1="16" y1="12" x2="16" y2="116" stroke="hsl(var(--primary))" strokeOpacity="0.35" strokeWidth="1.2" />
      {rows.map((r) => {
        let curX = 22;
        return (
          <g key={r.y}>
            {r.segs.map((seg, i) => {
              const x = curX;
              curX += seg.w;
              const h = 18;
              return (
                <g key={i}>
                  <rect x={x} y={r.y} width={seg.w} height={h} fill={seg.c} fillOpacity="0.88" />
                  <polygon
                    points={`${x},${r.y} ${x + 7},${r.y - 6} ${x + seg.w + 7},${r.y - 6} ${x + seg.w},${r.y}`}
                    fill={seg.t}
                    fillOpacity="0.95"
                  />
                  {i === r.segs.length - 1 && (
                    <polygon
                      points={`${x + seg.w},${r.y} ${x + seg.w + 7},${r.y - 6} ${x + seg.w + 7},${r.y + h - 6} ${x + seg.w},${r.y + h}`}
                      fill={seg.s}
                      fillOpacity="0.9"
                    />
                  )}
                </g>
              );
            })}
          </g>
        );
      })}
    </svg>
  );
}

const CHART_PLACEMENTS: Array<{
  Component: React.FC<{ className?: string }>;
  className: string;
}> = [
  // Top / Hero section (left, right & lower flanks)
  {
    Component: Bg3DBarCluster,
    className: "animate-float-slow top-[1.5%] -left-10 w-64 sm:left-3 sm:w-72 lg:left-6 lg:w-80 opacity-60 dark:opacity-50 blur-[2.5px]",
  },
  {
    Component: Bg3DDonut,
    className: "animate-float-slow-alt top-[1.8%] -right-10 w-60 sm:right-3 sm:w-68 lg:right-8 lg:w-76 opacity-60 dark:opacity-50 blur-[2.5px]",
  },
  {
    Component: Bg3DRibbonTrend,
    className: "animate-float-slow-alt top-[11%] -left-6 sm:left-6 lg:left-14 w-64 sm:w-72 opacity-55 dark:opacity-45 blur-[2.5px]",
  },
  {
    Component: Bg3DStackedBlocks,
    className: "animate-float-slow top-[11.5%] -right-6 sm:right-6 lg:right-14 w-60 sm:w-68 opacity-55 dark:opacity-45 blur-[2.5px]",
  },
  // Transition gap between Hero & How It Works
  {
    Component: Bg3DTreemap,
    className: "animate-float-slow top-[20%] left-[4%] lg:left-[12%] w-56 sm:w-64 opacity-50 dark:opacity-40 blur-[3px]",
  },
  {
    Component: Bg3DPie,
    className: "animate-float-slow-alt top-[20.5%] right-[4%] lg:right-[10%] w-56 sm:w-64 opacity-50 dark:opacity-40 blur-[3px]",
  },
  // How It Works section
  {
    Component: Bg3DFunnel,
    className: "animate-float-slow-alt top-[29.5%] -left-8 sm:left-4 lg:left-10 w-60 sm:w-68 opacity-55 dark:opacity-42 blur-[2.5px]",
  },
  {
    Component: Bg3DHorizontalBars,
    className: "animate-float-slow top-[30%] -right-8 sm:right-4 lg:right-10 w-60 sm:w-72 opacity-55 dark:opacity-42 blur-[2.5px]",
  },
  // Transition gap between How It Works & Operations
  {
    Component: Bg3DBarCluster,
    className: "animate-float-slow top-[39.5%] left-[6%] lg:left-[14%] w-60 sm:w-68 opacity-50 dark:opacity-40 blur-[3px]",
  },
  {
    Component: Bg3DRibbonTrend,
    className: "animate-float-slow-alt top-[40%] right-[5%] lg:right-[12%] w-60 sm:w-68 opacity-50 dark:opacity-40 blur-[3px]",
  },
  // Operations section
  {
    Component: Bg3DDonut,
    className: "animate-float-slow-alt top-[49.5%] -left-8 sm:left-4 lg:left-8 w-60 sm:w-68 opacity-55 dark:opacity-42 blur-[2.5px]",
  },
  {
    Component: Bg3DTreemap,
    className: "animate-float-slow top-[50%] -right-8 sm:right-4 lg:right-8 w-60 sm:w-68 opacity-55 dark:opacity-42 blur-[2.5px]",
  },
  // Transition gap between Operations & Visuals
  {
    Component: Bg3DStackedBlocks,
    className: "animate-float-slow top-[59%] left-[5%] lg:left-[12%] w-56 sm:w-64 opacity-50 dark:opacity-40 blur-[3px]",
  },
  {
    Component: Bg3DFunnel,
    className: "animate-float-slow-alt top-[59.5%] right-[5%] lg:right-[12%] w-56 sm:w-64 opacity-50 dark:opacity-40 blur-[3px]",
  },
  // Visuals section
  {
    Component: Bg3DPie,
    className: "animate-float-slow-alt top-[68.5%] -left-8 sm:left-4 lg:left-10 w-60 sm:w-68 opacity-55 dark:opacity-42 blur-[3px]",
  },
  {
    Component: Bg3DHorizontalBars,
    className: "animate-float-slow top-[69%] -right-8 sm:right-4 lg:right-10 w-60 sm:w-68 opacity-55 dark:opacity-42 blur-[3px]",
  },
  // About section & gap
  {
    Component: Bg3DRibbonTrend,
    className: "animate-float-slow top-[78.5%] left-[3%] lg:left-[9%] w-64 sm:w-72 opacity-52 dark:opacity-42 blur-[2.5px]",
  },
  {
    Component: Bg3DBarCluster,
    className: "animate-float-slow-alt top-[79%] right-[3%] lg:right-[9%] w-64 sm:w-72 opacity-52 dark:opacity-42 blur-[2.5px]",
  },
  // FAQ & Footer bottom band
  {
    Component: Bg3DTreemap,
    className: "animate-float-slow-alt top-[88.5%] -left-6 sm:left-6 lg:left-12 w-60 sm:w-68 opacity-52 dark:opacity-42 blur-[2.5px]",
  },
  {
    Component: Bg3DDonut,
    className: "animate-float-slow top-[89%] -right-6 sm:right-6 lg:right-12 w-60 sm:w-68 opacity-52 dark:opacity-42 blur-[2.5px]",
  },
];

export const LandingBackgroundScene: React.FC = () => {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden select-none"
    >
      {/* Continuous full-height ambient colored glow orbs */}
      <div className="absolute -top-28 left-[-8%] h-[420px] w-[420px] rounded-full bg-primary/18 blur-3xl dark:bg-primary/20" />
      <div className="absolute top-[8%] right-[-6%] h-[380px] w-[380px] rounded-full bg-sky-400/18 blur-3xl dark:bg-sky-500/16" />
      <div className="absolute top-[28%] left-[-6%] h-[400px] w-[400px] rounded-full bg-emerald-400/14 blur-3xl dark:bg-emerald-500/12" />
      <div className="absolute top-[46%] right-[-8%] h-[420px] w-[420px] rounded-full bg-violet-500/14 blur-3xl dark:bg-violet-500/16" />
      <div className="absolute top-[65%] left-[-8%] h-[420px] w-[420px] rounded-full bg-amber-400/12 blur-3xl dark:bg-amber-500/10" />
      <div className="absolute top-[84%] right-[-6%] h-[420px] w-[420px] rounded-full bg-primary/16 blur-3xl dark:bg-primary/18" />

      {/* Full-height geometric grid & repeating data-flow sketch pattern */}
      <svg
        className="absolute inset-0 h-full w-full opacity-[0.48] dark:opacity-[0.36]"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <pattern id="dcDotGrid" width="34" height="34" patternUnits="userSpaceOnUse">
            <circle cx="1.5" cy="1.5" r="1.1" fill="hsl(var(--primary))" fillOpacity="0.24" />
          </pattern>
          <pattern id="dcIsoGrid" width="120" height="120" patternUnits="userSpaceOnUse">
            <path
              d="M 120 0 L 0 0 0 120"
              fill="none"
              stroke="hsl(var(--border))"
              strokeWidth="0.7"
              strokeOpacity="0.48"
            />
          </pattern>
          {/* Repeating full-height geometric & data-flow sketch band every 520px */}
          <pattern id="dcDataFlowSketches" width="1440" height="520" patternUnits="userSpaceOnUse">
            <g
              fill="none"
              stroke="hsl(var(--primary))"
              strokeOpacity="0.24"
              strokeWidth="1.25"
              strokeLinecap="round"
            >
              <path d="M -30 110 C 180 40, 290 210, 520 130 S 880 70, 1140 165 T 1480 115" strokeDasharray="5 6" />
              <path d="M -20 380 C 210 310, 340 460, 610 365 S 980 310, 1230 415 T 1480 360" strokeDasharray="6 6" />
            </g>
            {/* Geometric wireframe sketches & pipeline nodes */}
            <g stroke="hsl(var(--primary))" strokeOpacity="0.28" fill="none" strokeWidth="1.1">
              <polygon points="88,72 124,54 160,72 124,90" />
              <path d="M88 72 V110 L124 128 V90 M160 72 V110 L124 128" />
              <polygon points="1310,275 1336,290 1336,320 1310,335 1284,320 1284,290" />
              <circle cx="1310" cy="305" r="9" strokeDasharray="3 3" />
              <circle cx="290" cy="145" r="5" fill="hsl(var(--background))" />
              <circle cx="1140" cy="165" r="4.5" fill="hsl(var(--primary))" fillOpacity="0.38" />
              <rect x="242" y="378" width="11" height="11" transform="rotate(45 247 383)" />
              <circle cx="1230" cy="415" r="5.5" fill="hsl(var(--background))" />
            </g>
          </pattern>
        </defs>

        <rect width="100%" height="100%" fill="url(#dcIsoGrid)" />
        <rect width="100%" height="100%" fill="url(#dcDotGrid)" />
        <rect width="100%" height="100%" fill="url(#dcDataFlowSketches)" />
      </svg>

      {/* Colored 3D sketched charts filling top-to-bottom */}
      {CHART_PLACEMENTS.map((item, index) => {
        const ChartComp = item.Component;
        return (
          <div key={index} className={`absolute ${item.className}`}>
            <ChartComp className="h-auto w-full drop-shadow-md" />
          </div>
        );
      })}

      {/* Soft readability frosted veil across the entire background */}
      <div className="absolute inset-0 backdrop-blur-[1.5px] bg-[radial-gradient(ellipse_78%_30%_at_50%_10%,hsl(var(--background)/0.78)_0%,hsl(var(--background)/0.38)_65%,hsl(var(--background)/0.2)_100%)]" />
    </div>
  );
};
