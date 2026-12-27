import {
  ArrowRight,
  BarChart3,
  Bot,
  CheckCircle2,
  ChevronDown,
  Cpu,
  FileSpreadsheet,
  Filter,
  HelpCircle,
  Layers,
  Mail,
  Menu,
  Search,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Upload,
  UserCheck,
  Wand2,
  X,
} from "lucide-react";
import * as React from "react";
import { Link, useNavigate } from "react-router-dom";

import { applyOperation, loadSampleDataset } from "@/api/client";
import { Dashboard3DPreview } from "@/components/landing/Dashboard3DPreview";
import { LandingBackgroundScene } from "@/components/landing/LandingBackgroundScene";
import { BusinessInsightsCard } from "@/components/ui/BusinessInsightsCard";
import { Badge, Button, Card, Input, Modal } from "@/components/ui/primitives";
import { ThemeSwitcher } from "@/components/ui/ThemeSwitcher";
import { useToast } from "@/components/ui/ToastProvider";
import { UploadModal } from "@/components/workspace/UploadModal";
import { OPERATIONS_CATALOG, type OperationGroup } from "@/data/operationsCatalog";
import type { ThemeMode } from "@/hooks/useTheme";

interface LandingPageProps {
  themeMode: ThemeMode;
  onChangeThemeMode: (mode: ThemeMode) => void;
}

const HEADER_SECTIONS = [
  { id: "overview", label: "Overview" },
  { id: "how-it-works", label: "How It Works" },
  { id: "operations", label: "Operations" },
  { id: "visuals", label: "Visuals" },
  { id: "about", label: "About" },
  { id: "faq", label: "FAQ" },
] as const;

type SectionId = (typeof HEADER_SECTIONS)[number]["id"];

const ONE_OP_DEMOS = [
  {
    id: "trim",
    label: "#1 Trim Whitespace",
    column: "Customer Name",
    option: "Leading, trailing & extra internal spaces",
    rows: [
      { before: '"  alice   smith  "', after: '"alice smith"' },
      { before: '"  BOB   JOHNSON "', after: '"BOB JOHNSON"' },
      { before: "<missing>", after: "<missing> (preserved)" },
    ],
  },
  {
    id: "date",
    label: "#4 Standardize Dates",
    column: "Order Date",
    option: "Target format: YYYY-MM-DD",
    rows: [
      { before: '"15/01/2024"', after: '"2024-01-15"' },
      { before: '"Jan 28, 2024"', after: '"2024-01-28"' },
      { before: '"2024.02.05"', after: '"2024-02-05"' },
    ],
  },
  {
    id: "currency",
    label: "#5 Format Currency",
    column: "Unit Price",
    option: "Symbol: $ (strip commas & accounting parens)",
    rows: [
      { before: '"USD 1,250.5"', after: '"$1,250.50"' },
      { before: '"(45.00)"', after: '"-$45.00"' },
      { before: '"99.9"', after: '"$99.90"' },
    ],
  },
];

const OPERATION_GROUPS: Array<"All" | OperationGroup> = [
  "All",
  "Quick",
  "Text & Structure",
  "Dates & Numbers",
  "Rows & Columns",
];

const FAQS = [
  {
    q: "What file formats and sizes are supported?",
    a: "You can upload Excel (.xlsx, .xlsm, .xls, .xlsb) and CSV (.csv) files up to 25 MB (and up to 250,000 rows). Multi-sheet Excel workbooks let you switch between sheets, clean each sheet or Quick Clean all sheets in 1 click, and download the same multi-sheet workbook.",
  },
  {
    q: "How is my uploaded data protected and deleted?",
    a: "No sign-in is needed and we never back up or store your files in a database. Each session runs in an isolated temporary directory that is wiped when you close the site/tab, click 'Delete Data', choose delete-after-download, or after 1 hour of inactivity.",
  },
  {
    q: "Does it preserve leading zeros in ZIP codes and long IDs?",
    a: "Yes. Both CSV and Excel loaders keep text identifiers and long numeric IDs intact on load instead of stripping leading zeros or converting large IDs to scientific notation.",
  },
  {
    q: "Where do downloaded files get saved?",
    a: "Web browsers save downloads to your browser's Downloads folder. Files are named <original_name>_cleaned.xlsx (with all sheets preserved) and <original_name>_cleaned.csv.",
  },
];

export function LandingPage({ themeMode, onChangeThemeMode }: LandingPageProps) {
  const navigate = useNavigate();
  const { pushToast } = useToast();
  const [uploadOpen, setUploadOpen] = React.useState(false);
  const [opsModalOpen, setOpsModalOpen] = React.useState(false);
  const [loadingSample, setLoadingSample] = React.useState(false);
  const [quickCleaningSample, setQuickCleaningSample] = React.useState(false);
  const [loadingVisualSample, setLoadingVisualSample] = React.useState(false);
  const [openFaq, setOpenFaq] = React.useState<number | null>(0);
  const [activeSection, setActiveSection] = React.useState<SectionId>("overview");
  const [activeDemoId, setActiveDemoId] = React.useState<string>("trim");
  const [opGroupFilter, setOpGroupFilter] = React.useState<"All" | OperationGroup>("All");
  const [opSearch, setOpSearch] = React.useState("");
  const [mobileNavOpen, setMobileNavOpen] = React.useState(false);

  React.useEffect(() => {
    const sectionEls = HEADER_SECTIONS.map((s) => document.getElementById(s.id)).filter(
      (el): el is HTMLElement => el !== null,
    );
    if (sectionEls.length === 0) return;

    const updateActiveFromScroll = () => {
      const scrollY = window.scrollY;
      if (scrollY < 40) {
        setActiveSection("overview");
        return;
      }
      if (window.innerHeight + scrollY >= document.documentElement.scrollHeight - 24) {
        setActiveSection("faq");
        return;
      }
      const marker = scrollY + 110;
      let current: SectionId = "overview";
      for (const el of sectionEls) {
        if (el.offsetTop <= marker) {
          current = el.id as SectionId;
        }
      }
      setActiveSection(current);
    };

    updateActiveFromScroll();
    window.addEventListener("scroll", updateActiveFromScroll, { passive: true });
    return () => window.removeEventListener("scroll", updateActiveFromScroll);
  }, []);

  const scrollToSection = (id: SectionId) => {
    setActiveSection(id);
    setMobileNavOpen(false);
    if (id === "overview") {
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    const el = document.getElementById(id);
    if (!el) return;
    const headerOffset = 72;
    const targetTop = Math.max(0, el.getBoundingClientRect().top + window.scrollY - headerOffset);
    window.scrollTo({ top: targetTop, behavior: "smooth" });
  };

  const prefetchVisual = () => {
    void import("@/pages/VisualPage");
  };

  const activeDemo = ONE_OP_DEMOS.find((d) => d.id === activeDemoId) ?? ONE_OP_DEMOS[0];

  const filteredOperations = React.useMemo(() => {
    const q = opSearch.trim().toLowerCase();
    return OPERATIONS_CATALOG.filter((op) => {
      const groupOk = opGroupFilter === "All" || op.group === opGroupFilter;
      if (!groupOk) return false;
      if (!q) return true;
      return (
        op.name.toLowerCase().includes(q) ||
        op.shortDesc.toLowerCase().includes(q) ||
        op.helpText.toLowerCase().includes(q)
      );
    });
  }, [opGroupFilter, opSearch]);

  const handleTrySample = async () => {
    setLoadingSample(true);
    try {
      await loadSampleDataset("demo_data");
      navigate("/workspace");
    } catch (err) {
      pushToast("error", err instanceof Error ? err.message : "Could not load sample dataset.");
    } finally {
      setLoadingSample(false);
    }
  };

  const handleOneClickQuickCleanSample = async () => {
    setQuickCleaningSample(true);
    try {
      await loadSampleDataset("demo_data");
      const res = await applyOperation({
        operation: "quick_clean_all",
        columns: [],
        params: { auto_fix: true },
      });
      pushToast("success", `1-Click Quick Clean complete: ${res.summary}`);
      navigate("/workspace");
    } catch (err) {
      pushToast("error", err instanceof Error ? err.message : "Could not run Quick Clean.");
    } finally {
      setQuickCleaningSample(false);
    }
  };

  const handleTryVisualSample = async () => {
    setLoadingVisualSample(true);
    try {
      await loadSampleDataset("demo_data");
      navigate("/visual");
    } catch (err) {
      pushToast("error", err instanceof Error ? err.message : "Could not load sample for Visuals.");
    } finally {
      setLoadingVisualSample(false);
    }
  };

  return (
    <div className="relative min-h-screen flex flex-col bg-background text-foreground overflow-x-clip">
      <LandingBackgroundScene />

      {/* Sticky Header with Single-Row Desktop Nav & Mobile Menu */}
      <header className="sticky top-0 z-50 border-b border-border/60 bg-card/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-nowrap items-center justify-between gap-2 whitespace-nowrap px-4 py-2.5 sm:px-6">
          <button
            type="button"
            onClick={() => scrollToSection("overview")}
            className="flex shrink-0 items-center gap-2 font-semibold text-left"
          >
            <span className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
              <FileSpreadsheet className="h-4 w-4 sm:h-5 sm:w-5" />
            </span>
            <span className="text-sm sm:text-base lg:text-lg">DataClean Studio</span>
          </button>

          <nav aria-label="Page sections" className="hidden lg:flex items-center gap-0.5 xl:gap-1">
            {HEADER_SECTIONS.map((sec) => {
              const isActive = activeSection === sec.id;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => scrollToSection(sec.id)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs xl:text-sm font-medium transition-all ${
                    isActive
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  }`}
                >
                  {sec.label}
                </button>
              );
            })}
          </nav>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <Link
              to="/help"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs xl:text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <HelpCircle className="h-4 w-4" />
              <span className="hidden sm:inline">Help</span>
            </Link>
            <ThemeSwitcher themeMode={themeMode} onChange={onChangeThemeMode} compact />
            <Link to="/workspace">
              <Button variant="primary" size="sm" className="whitespace-nowrap">
                Open Workspace
              </Button>
            </Link>
            <Button
              variant="outline"
              size="icon"
              className="h-9 w-9 lg:hidden"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              aria-label={mobileNavOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={mobileNavOpen}
            >
              {mobileNavOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </Button>
          </div>
        </div>

        {mobileNavOpen && (
          <nav
            aria-label="Mobile sections"
            className="border-t border-border/60 bg-card/95 px-4 py-2.5 lg:hidden"
          >
            <div className="flex flex-wrap gap-1.5">
              {HEADER_SECTIONS.map((sec) => {
                const isActive = activeSection === sec.id;
                return (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => scrollToSection(sec.id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                      isActive
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted/60 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {sec.label}
                  </button>
                );
              })}
            </div>
          </nav>
        )}
      </header>

      <main className="relative z-10 flex-1">
        {/* SECTION 1: Overview / Hero (blurred 3D charts & geometric sketches in background) */}
        <section
          id="overview"
          className="mx-auto max-w-7xl px-5 py-8 text-center sm:px-8 sm:py-12 scroll-mt-20"
        >
          <div className="mx-auto max-w-5xl rounded-3xl border border-border/50 bg-background/60 px-5 py-7 shadow-sm backdrop-blur-md sm:px-10 sm:py-9">
            <div className="mb-4 flex flex-wrap items-center justify-center gap-2">
              <Badge variant="success" className="px-3.5 py-1 text-sm shadow-sm">
                <UserCheck className="mr-1.5 h-3.5 w-3.5" />
                No Sign-In &bull; No Backups &bull; Close Site = Data Wiped
              </Badge>
              <Badge variant="accent" className="px-3.5 py-1 text-sm shadow-sm">
                Up to 250,000 Rows &bull; Multi-Sheet Excel Supported
              </Badge>
              <Badge variant="neutral" className="px-3.5 py-1 text-sm shadow-sm">
                .xlsx &bull; .xlsm &bull; .xls &bull; .xlsb &bull; .csv
              </Badge>
            </div>

            <h1 className="mx-auto max-w-4xl text-3xl font-extrabold tracking-tight text-foreground sm:text-5xl lg:text-[3.2rem] lg:leading-[1.13]">
              <span className="block sm:whitespace-nowrap">Clean messy spreadsheets &amp;</span>
              <span className="block sm:whitespace-nowrap">generate visual charts in</span>
              <span className="block text-primary">one click</span>
            </h1>
            <p className="mx-auto mt-4 max-w-3xl text-base text-foreground/85 sm:text-lg lg:text-[1.08rem] leading-relaxed">
              <span className="lg:block">
                Upload single CSVs or <strong>multi-sheet Excel workbooks</strong> (up to{" "}
                <strong>250,000 rows</strong>).
              </span>{" "}
              <span className="lg:block">
                Run <strong>1-Click Quick Clean</strong> or{" "}
                <strong>1-Click Generate Visualization Charts</strong>, export
              </span>{" "}
              <span className="lg:block">
                all cleaned sheets, and close the tab to wipe everything automatically.
              </span>
            </p>

            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <Button size="lg" className="shadow-md shadow-primary/20" onClick={() => setUploadOpen(true)}>
                <Upload className="h-5 w-5" />
                Upload file
              </Button>
              <Button
                variant="outline"
                size="lg"
                className="min-w-[232px] border-primary/30 bg-card/90 shadow-sm backdrop-blur-sm hover:bg-accent"
                disabled={quickCleaningSample || loadingSample || loadingVisualSample}
                onClick={() => void handleOneClickQuickCleanSample()}
              >
                <Wand2 className="h-5 w-5 text-primary" />
                {quickCleaningSample ? "Running Quick Clean..." : "1-Click Quick Clean"}
              </Button>
              <Button
                variant="outline"
                size="lg"
                className="min-w-[325px] bg-card/90 shadow-sm backdrop-blur-sm hover:bg-accent"
                disabled={loadingVisualSample || quickCleaningSample || loadingSample}
                onMouseEnter={prefetchVisual}
                onFocus={prefetchVisual}
                onClick={() => void handleTryVisualSample()}
              >
                <BarChart3 className="h-5 w-5 text-primary" />
                {loadingVisualSample ? "Generating Charts..." : "1-Click Generate Visualization Charts"}
              </Button>
              <Button
                variant="outline"
                size="lg"
                className="min-w-[205px] border-primary/25 bg-card/90 shadow-sm backdrop-blur-sm hover:bg-accent"
                disabled={loadingSample || quickCleaningSample || loadingVisualSample}
                onClick={() => void handleTrySample()}
              >
                <Sparkles className="h-5 w-5 text-primary" />
                {loadingSample ? "Loading sample..." : "Try Demo Data"}
              </Button>
            </div>

            {/* Highlighted Capacity & Multi-Sheet Strip */}
            <div className="mx-auto mt-10 grid max-w-4xl grid-cols-1 gap-4 sm:grid-cols-3 text-left">
              <Card className="p-5 border-primary/20 bg-card/90 backdrop-blur-md shadow-sm transition-all hover:border-primary/40 hover:shadow-md">
                <p className="text-xs font-semibold uppercase tracking-wide text-primary">
                  High Row Capacity
                </p>
                <p className="mt-1.5 text-lg font-bold text-foreground">Up to 250,000 Rows</p>
                <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
                  Clean &amp; visualize up to 250k rows and 500 columns (25 MB limit).
                </p>
              </Card>
              <Card className="p-5 border-primary/20 bg-card/90 backdrop-blur-md shadow-sm transition-all hover:border-primary/40 hover:shadow-md">
                <p className="text-xs font-semibold uppercase tracking-wide text-primary">
                  Multi-Sheet Excel Files
                </p>
                <p className="mt-1.5 text-lg font-bold text-foreground">Clean &amp; Download All Sheets</p>
                <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
                  Clean every sheet one-by-one or in 1 click, and download the exact same multi-sheet Excel file.
                </p>
              </Card>
              <Card className="p-5 border-emerald-200/80 bg-card/90 backdrop-blur-md shadow-sm transition-all hover:border-emerald-400/60 hover:shadow-md dark:border-emerald-900/60">
                <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                  Zero Sign-In &amp; No Backups
                </p>
                <p className="mt-1.5 text-lg font-bold text-foreground">Close Site = Data Wiped</p>
                <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
                  Never backed up on the server. Close your tab to remove everything.
                </p>
              </Card>
            </div>
          </div>
        </section>

        {/* SECTION 2: How It Works (Seamless soft frosted surface) */}
        <section
          id="how-it-works"
          className="bg-muted/15 py-16 backdrop-blur-[1px] scroll-mt-20"
        >
          <div className="mx-auto max-w-7xl px-5 sm:px-8 space-y-10">
            <div className="text-center max-w-2xl mx-auto">
              <h2 className="text-3xl font-bold tracking-tight">
                Data Clean Made Easy in 3 Steps
              </h2>
              <p className="mt-2 text-base text-muted-foreground">
                Start with 1 operation or automate everything in 1 click—with 25-step Undo/Redo.
              </p>
            </div>

            {/* Compact 3-Step Flow */}
            <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
              {[
                {
                  step: "1. Upload",
                  desc: "Upload .xlsx, .xlsm, .xls, .xlsb, or .csv (up to 250,000 rows). Multi-sheet Excel files open with all sheets ready in one place.",
                },
                {
                  step: "2. Clean & Preview",
                  desc: "Clean each sheet on its own (with per-sheet Undo) or use 1-Click Quick Clean All Sheets. Preview cell-by-cell diffs before applying.",
                },
                {
                  step: "3. Visualize & Download",
                  desc: "Auto-generate charts, date filter, and slicers in 1 click, then download your cleaned multi-sheet Excel workbook or CSV.",
                },
              ].map((item) => (
                <Card key={item.step} className="p-6 bg-card/95 shadow-sm">
                  <Badge variant="accent">{item.step}</Badge>
                  <p className="mt-3 text-base leading-relaxed text-muted-foreground">{item.desc}</p>
                </Card>
              ))}
            </div>

            {/* Multi-Sheet Workbook Callout */}
            <Card className="p-6 sm:p-7 border-primary/25 bg-card/95 shadow-sm">
              <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                <div className="space-y-2 max-w-2xl">
                  <Badge variant="accent">
                    <Layers className="mr-1.5 h-3.5 w-3.5" />
                    Multi-Sheet Excel Support
                  </Badge>
                  <h3 className="text-xl sm:text-2xl font-bold tracking-tight">
                    Easy to Clean Multi-Sheet Files &amp; Download the Same Workbook
                  </h3>
                  <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
                    Have an Excel workbook with multiple sheets? Upload it once—every sheet
                    stays organized in one workspace and exports back together in a single cleaned
                    workbook.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:max-w-2xl text-sm">
                  <div className="rounded-xl border border-border/70 bg-muted/35 p-4 space-y-1">
                    <p className="font-semibold text-foreground">1. Switch Sheets Freely</p>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      Pick any sheet from the top bar; each sheet keeps its own 25-step Undo/Redo.
                    </p>
                  </div>
                  <div className="rounded-xl border border-border/70 bg-muted/35 p-4 space-y-1">
                    <p className="font-semibold text-foreground">2. Clean All Sheets Fast</p>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      Apply operations per sheet or run Quick Clean across all sheets in 1 click.
                    </p>
                  </div>
                  <div className="rounded-xl border border-border/70 bg-muted/35 p-4 space-y-1">
                    <p className="font-semibold text-foreground">3. Same Workbook Export</p>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      Download one cleaned .xlsx file with all your sheets and names preserved.
                    </p>
                  </div>
                </div>
              </div>
            </Card>

            {/* Interactive 1-Operation Walkthrough + 1-Click Quick Clean */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <Card className="p-6 sm:p-7 lg:col-span-7 space-y-5 bg-card/95 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <Badge variant="accent" className="mb-1.5">
                      Interactive 1-Operation Demo
                    </Badge>
                    <h3 className="text-xl font-semibold">See how 1 cleaning step works</h3>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {ONE_OP_DEMOS.map((demo) => (
                      <button
                        key={demo.id}
                        type="button"
                        onClick={() => setActiveDemoId(demo.id)}
                        className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                          activeDemoId === demo.id
                            ? "bg-primary text-primary-foreground shadow-sm"
                            : "bg-muted/70 text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {demo.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 text-xs">
                  {[
                    `1. Pick "${activeDemo.label}"`,
                    `2. Select "${activeDemo.column}"`,
                    "3. Preview Cell Diffs",
                    "4. Apply (Undo Safe)",
                  ].map((s) => (
                    <div
                      key={s}
                      className="rounded-lg bg-muted/55 px-3 py-2 font-medium text-foreground"
                    >
                      {s}
                    </div>
                  ))}
                </div>

                <div className="rounded-xl border border-border overflow-hidden">
                  <div className="flex items-center justify-between bg-muted/60 px-4 py-2 text-xs text-muted-foreground">
                    <span>
                      Column: <strong className="text-foreground">{activeDemo.column}</strong>
                    </span>
                    <span>{activeDemo.option}</span>
                  </div>
                  <div className="divide-y divide-border/70 text-sm font-mono">
                    {activeDemo.rows.map((r, i) => (
                      <div
                        key={i}
                        className="grid grid-cols-2 items-center gap-3 px-4 py-2.5 bg-background/80"
                      >
                        <span className="text-muted-foreground truncate">{r.before}</span>
                        <span className="text-emerald-700 dark:text-emerald-400 font-semibold truncate">
                          &rarr; {r.after}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </Card>

              <Card className="p-6 sm:p-7 lg:col-span-5 flex flex-col justify-between space-y-5 border-primary/25 bg-accent/35 shadow-sm">
                <div className="space-y-3">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-primary-foreground">
                      <Wand2 className="h-5 w-5" />
                    </span>
                    <div>
                      <Badge variant="success">Automated 1-Click Pipeline</Badge>
                      <h3 className="text-xl font-bold mt-0.5">Quick Clean All</h3>
                    </div>
                  </div>
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    Clean an entire messy workbook in a single click using our fast backend rules:
                  </p>
                  <ul className="space-y-2 text-sm text-foreground">
                    {[
                      "Clean one sheet or every sheet in a multi-sheet workbook",
                      "Drop blank & whitespace-only rows/columns",
                      "Standardize column headers to snake_case",
                      "Trim leading, trailing & extra internal spaces",
                      "Remove exact duplicate rows",
                      "Auto-fix dates, numbers, emails & names",
                    ].map((step) => (
                      <li key={step} className="flex items-start gap-2">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                        <span>{step}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="flex flex-wrap gap-2.5 pt-1">
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={quickCleaningSample}
                    onClick={() => void handleOneClickQuickCleanSample()}
                  >
                    <Wand2 className="h-4 w-4" />
                    {quickCleaningSample ? "Cleaning..." : "Run 1-Click Quick Clean"}
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => setUploadOpen(true)}>
                    <Upload className="h-4 w-4" />
                    Upload &amp; Clean
                  </Button>
                </div>
              </Card>
            </div>
          </div>
        </section>

        {/* SECTION 3: 17 Operations Summary + Big Pop-Up Modal Trigger (Clean Page!) */}
        <section
          id="operations"
          className="relative overflow-hidden mx-auto max-w-7xl px-5 py-16 sm:px-8 scroll-mt-20"
        >
          <Card className="p-7 sm:p-9 bg-card/90 backdrop-blur-md shadow-sm">
            <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
              <div className="space-y-3 max-w-2xl">
                <Badge variant="accent">
                  <Layers className="mr-1.5 h-3.5 w-3.5" />
                  17 Built-in Operations
                </Badge>
                <h2 className="text-3xl font-bold tracking-tight">
                  Every Cleaning Tool You Need — Without Clutter
                </h2>
                <p className="text-base text-muted-foreground leading-relaxed">
                  From trimming spaces, splitting/merging columns, formatting currencies, and
                  standardizing mixed dates to deduplicating, filtering rows, and auto-fixing types—open
                  the full interactive directory to inspect every operation and its before/after example.
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  {["Quick Clean (1)", "Text & Structure (6)", "Dates & Numbers (4)", "Rows & Columns (6)"].map(
                    (grp) => (
                      <Badge key={grp} variant="neutral" className="px-3 py-1 text-xs">
                        {grp}
                      </Badge>
                    ),
                  )}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row lg:flex-col gap-3 shrink-0">
                <Button size="lg" onClick={() => setOpsModalOpen(true)}>
                  <Sparkles className="h-5 w-5" />
                  View All 17 Operations
                </Button>
                <Link to="/help" className="inline-flex">
                  <Button variant="outline" size="lg" className="w-full">
                    Open Help Guide
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
              </div>
            </div>
          </Card>
        </section>

        {/* SECTION 4: Instant Charts & KPIs — Auto-Generated Visuals */}
        <section
          id="visuals"
          className="bg-muted/15 py-16 backdrop-blur-[1px] scroll-mt-20"
        >
          <div className="mx-auto max-w-7xl px-5 sm:px-8">
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-center">
              <div className="lg:col-span-5 space-y-5">
                <Badge variant="accent">1-Click Auto Visual Analytics</Badge>
                <h2 className="text-3xl font-bold tracking-tight">
                  Instant KPIs, Auto Slicers, Date Filter &amp; Visual Charts
                </h2>
                <p className="text-base text-muted-foreground leading-relaxed">
                  Click <strong>Visual</strong> after cleaning up to <strong>250,000 rows</strong>.
                  Our backend automatically detects Dates, Measures, and Categories to build KPIs,
                  Date Filter, Slicers, and clean visual charts—with zero manual setup.
                </p>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-sm">
                  {[
                    {
                      icon: TrendingUp,
                      title: "Auto-Generated Visuals",
                      desc: "KPI cards, Column + Line, Line, Bar, Top 10 Horizontal Bar, Donut, Pie & Grouped Bar, picked from your columns.",
                    },
                    {
                      icon: Filter,
                      title: "Auto Date Filter & Slicers",
                      desc: "Automatically created slicers & date ranges update every KPI and chart live.",
                    },
                  ].map((item) => {
                    const Icon = item.icon;
                    return (
                      <Card key={item.title} className="p-4 space-y-1 bg-card/90 backdrop-blur-md">
                        <div className="flex items-center gap-2 font-semibold text-foreground">
                          <Icon className="h-4 w-4 text-primary" />
                          <span>{item.title}</span>
                        </div>
                        <p className="text-xs text-muted-foreground leading-relaxed">{item.desc}</p>
                      </Card>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <Button
                    variant="primary"
                    size="md"
                    disabled={loadingVisualSample}
                    onMouseEnter={prefetchVisual}
                    onFocus={prefetchVisual}
                    onClick={() => void handleTryVisualSample()}
                  >
                    <BarChart3 className="h-4 w-4" />
                    {loadingVisualSample ? "Generating Charts..." : "1-Click Generate Visualization Charts"}
                  </Button>
                  <Link to="/visual" onMouseEnter={prefetchVisual} onFocus={prefetchVisual}>
                    <Button variant="outline" size="md" className="bg-card/85 backdrop-blur-sm">
                      Open Visuals
                    </Button>
                  </Link>
                </div>
              </div>

              {/* Right Side: Interactive 3D Dashboard (1 Slicer, 2 KPI Cards, 1 3D Bar Chart, 1 3D Pie Chart) */}
              <div className="lg:col-span-7">
                <Dashboard3DPreview />
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 5: About, Zero-Backup Privacy & Creator Contact */}
        <section
          id="about"
          className="mx-auto max-w-6xl px-5 py-16 sm:px-8 scroll-mt-20"
        >
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
            <Card className="p-7 sm:p-8 lg:col-span-7 space-y-4 bg-card/90 backdrop-blur-md shadow-sm">
              <Badge variant="success">
                <ShieldCheck className="mr-1.5 h-3.5 w-3.5" />
                Zero Sign-In &bull; Zero Server Backups
              </Badge>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
                About DataClean Studio &amp; Security
              </h2>
              <p className="text-base leading-relaxed text-muted-foreground">
                We built our own custom intelligent rule &amp; formula engine directly inside our
                Python backend (powered by pandas &amp; openpyxl — without sending your data to
                external third-party AI APIs), which is why both data cleaning and visualization
                charts run fast.
              </p>
              <p className="text-base leading-relaxed text-muted-foreground">
                <strong>Main advantage:</strong> You never need to sign in, and we never save or
                back up your files on the server. When you close the app (or click{" "}
                <strong>Delete Data</strong>), your active session and temporary files are removed
                from our backend automatically.
              </p>
            </Card>

            <Card className="p-7 sm:p-8 lg:col-span-5 flex flex-col justify-between space-y-5 border-primary/25 bg-muted/35 shadow-sm">
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
                    <Cpu className="h-6 w-6" />
                  </span>
                  <div>
                    <h3 className="text-lg font-bold text-foreground">Built by Prit</h3>
                    <p className="text-xs text-muted-foreground">
                      Data Analyst &bull; Power BI &bull; Automation &bull; Agent Builder
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Badge variant="accent">Data Analyst</Badge>
                  <Badge variant="warning">
                    <BarChart3 className="mr-1 h-3 w-3" />
                    Power BI
                  </Badge>
                  <Badge variant="success">Automation</Badge>
                  <Badge variant="neutral">
                    <Bot className="mr-1 h-3 w-3" />
                    AI Agents
                  </Badge>
                </div>

                <p className="text-sm text-muted-foreground leading-relaxed">
                  Looking for custom data analytics pipelines, automated Excel/CSV workflows, or
                  intelligent agents? Reach out directly:
                </p>
              </div>

              <a
                href="mailto:prit.analyst@gmail.com"
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-primary/30 bg-card px-4 py-2.5 text-sm font-semibold text-primary hover:bg-accent transition-colors"
              >
                <Mail className="h-4 w-4" />
                prit.analyst@gmail.com
              </a>
            </Card>
          </div>
        </section>

        {/* SECTION 6: FAQ (Seamless soft tint, no divider lines) */}
        <section id="faq" className="min-h-[60vh] bg-muted/15 py-16 pb-24 backdrop-blur-[1px] scroll-mt-20">
          <div className="mx-auto max-w-4xl px-5 sm:px-8">
            <h2 className="text-center text-3xl font-bold tracking-tight">
              Frequently Asked Questions
            </h2>
            <div className="mt-8 space-y-3.5">
              {FAQS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <Card key={item.q} className="overflow-hidden bg-card/90 backdrop-blur-md">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      className="flex w-full items-center justify-between gap-4 px-6 py-4 text-left text-base font-semibold hover:bg-muted/40"
                    >
                      <span>{item.q}</span>
                      <ChevronDown
                        className={`h-5 w-5 shrink-0 transition-transform ${isOpen ? "rotate-180" : ""}`}
                      />
                    </button>
                    {isOpen && (
                      <div className="px-6 pb-5 pt-1 text-base leading-relaxed text-muted-foreground">
                        {item.a}
                      </div>
                    )}
                  </Card>
                );
              })}
            </div>

            <div className="mt-8">
              <BusinessInsightsCard asLink />
            </div>
          </div>
        </section>
      </main>

      <footer className="relative z-10 border-t border-border/60 bg-card/85 backdrop-blur-md py-7">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 text-sm text-muted-foreground sm:px-8">
          <span>DataClean Studio &mdash; No Sign-In &bull; Zero Backup Data Cleaning</span>
          <div className="flex items-center gap-5">
            <Link to="/workspace" className="hover:text-foreground">
              Workspace
            </Link>
            <Link to="/visual" className="hover:text-foreground">
              Visuals
            </Link>
            <Link to="/help" className="hover:text-foreground">
              Help
            </Link>
            <a href="mailto:prit.analyst@gmail.com" className="hover:text-foreground">
              prit.analyst@gmail.com
            </a>
          </div>
        </div>
      </footer>

      {/* Big Pop-up Modal for All 17 Data Cleaning Operations */}
      <Modal
        open={opsModalOpen}
        onOpenChange={setOpsModalOpen}
        title="All 17 Data Cleaning Operations"
        description="Every operation supports live cell-diff preview, validation, and 25-step Undo/Redo."
        maxWidth="max-w-5xl"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {OPERATION_GROUPS.map((grp) => (
                <button
                  key={grp}
                  type="button"
                  onClick={() => setOpGroupFilter(grp)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    opGroupFilter === grp
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {grp === "All" ? `All (${OPERATIONS_CATALOG.length})` : grp}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                value={opSearch}
                onChange={(e) => setOpSearch(e.target.value)}
                placeholder="Search operations..."
                aria-label="Search all 17 operations"
                className="h-9 pl-9 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
            {filteredOperations.map((op) => (
              <Card key={op.id} className="p-4 space-y-2.5 bg-background/70">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-foreground">{op.name}</h3>
                  <Badge variant={op.group === "Quick" ? "success" : "accent"}>{op.group}</Badge>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">{op.helpText}</p>
                <div className="rounded-lg bg-muted/60 px-3 py-2 text-xs font-mono space-y-1">
                  <div className="truncate text-muted-foreground">
                    Before: <span className="text-foreground">{op.beforeExample}</span>
                  </div>
                  <div className="truncate text-emerald-700 dark:text-emerald-400">
                    After: {op.afterExample}
                  </div>
                </div>
              </Card>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
            <Button
              variant="secondary"
              onClick={() => {
                setOpsModalOpen(false);
                void handleOneClickQuickCleanSample();
              }}
            >
              <Wand2 className="h-4 w-4" />
              Try 1-Click Quick Clean
            </Button>
            <Link to="/workspace" onClick={() => setOpsModalOpen(false)}>
              <Button variant="primary">Open Workspace</Button>
            </Link>
          </div>
        </div>
      </Modal>

      <UploadModal
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        onUploaded={() => navigate("/workspace")}
      />
    </div>
  );
}
