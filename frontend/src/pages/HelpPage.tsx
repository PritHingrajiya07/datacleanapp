import {
  ArrowLeft,
  BarChart3,
  Bot,
  CheckCircle2,
  Cpu,
  Download,
  FileSpreadsheet,
  Keyboard,
  Mail,
  Sparkles,
  Upload,
} from "lucide-react";
import { Link } from "react-router-dom";

import { Badge, Button, Card } from "@/components/ui/primitives";
import { ThemeSwitcher } from "@/components/ui/ThemeSwitcher";
import type { ThemeMode } from "@/hooks/useTheme";

interface HelpPageProps {
  themeMode: ThemeMode;
  onChangeThemeMode: (mode: ThemeMode) => void;
}

const SIMPLE_STEPS = [
  {
    step: "Step 1",
    icon: Upload,
    title: "Upload & Clean Your File",
    points: [
      "Upload .xlsx, .xlsm, .xls, .xlsb, or .csv files up to 250,000 rows (25 MB).",
      "Multi-sheet Excel workbooks let you switch sheets from the toolbar and clean every sheet in one session.",
      "Click 'Quick Clean All (1-Click)' for instant cleanup, or pick any operation, preview cell diffs, and Apply (with 25-step Undo/Redo).",
    ],
  },
  {
    step: "Step 2",
    icon: BarChart3,
    title: "Visualize Automatically in 1 Click",
    points: [
      "Click the 'Visual' button in the top bar after uploading or cleaning your data.",
      "Our formula engine automatically generates KPI cards, charts, a Date Filter, and column Slicers.",
      "Use the Date Filter or Slicers (Product, City, Country, Pincode, etc.) to filter every visual at once.",
      "Click 'Download' to save the KPI cards and all charts as one PNG picture.",
    ],
  },
  {
    step: "Step 3",
    icon: Download,
    title: "Download Cleaned Files & Auto-Wipe",
    points: [
      "Click 'Export' to view before/after row and column counts and applied steps.",
      "Download your cleaned file as .xlsx (every sheet in one workbook), .csv, or both (.zip). Values that look like formulas are made safe.",
      "No sign-in or server backup is kept — just close the site (or click 'Delete Data') to wipe your session.",
    ],
  },
];

export function HelpPage({ themeMode, onChangeThemeMode }: HelpPageProps) {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-30 border-b border-border bg-card/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-5 py-3.5 sm:px-8">
          <div className="flex items-center gap-3">
            <Link to="/" className="flex items-center gap-2.5 font-semibold">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                <FileSpreadsheet className="h-5 w-5" />
              </span>
              <span className="text-base">DataClean Studio</span>
            </Link>
            <Badge variant="accent">How to Use &amp; Contact</Badge>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link to="/workspace">
              <Button variant="outline" size="sm">
                <ArrowLeft className="h-4 w-4" />
                Back to Workspace
              </Button>
            </Link>
            <ThemeSwitcher themeMode={themeMode} onChange={onChangeThemeMode} compact />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-5 py-12 sm:px-8 space-y-8">
        <div className="space-y-2">
          <Badge variant="success">Simple 3-Step Guide</Badge>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            How to Clean, Visualize &amp; Download
          </h1>
          <p className="text-base text-muted-foreground">
            Up to 250,000 rows &amp; multiple Excel sheets supported — with zero login and zero server backups.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          {SIMPLE_STEPS.map((item) => {
            const Icon = item.icon;
            return (
              <Card key={item.step} className="p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <Badge variant="accent">{item.step}</Badge>
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent text-primary">
                    <Icon className="h-4 w-4" />
                  </span>
                </div>
                <h2 className="text-lg font-semibold">{item.title}</h2>
                <ul className="space-y-2.5 text-sm text-muted-foreground leading-relaxed">
                  {item.points.map((pt) => (
                    <li key={pt} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </Card>
            );
          })}
        </div>

        <Card className="p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-accent text-primary">
              <Keyboard className="h-5 w-5" />
            </span>
            <div>
              <p className="text-base font-semibold">Quick Workspace Shortcuts</p>
              <p className="text-sm text-muted-foreground">
                <code>Ctrl+Z</code> Undo &bull; <code>Ctrl+Shift+Z</code> Redo &bull;{" "}
                <code>Ctrl+K</code> Search Operations
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/workspace">
              <Button variant="primary" size="sm">
                <Sparkles className="h-4 w-4" />
                Open Workspace
              </Button>
            </Link>
            <Link to="/visual">
              <Button variant="outline" size="sm">
                <BarChart3 className="h-4 w-4" />
                Open Visuals
              </Button>
            </Link>
          </div>
        </Card>

        {/* Contact & Expertise Card */}
        <Card className="p-7 border-primary/25 bg-muted/35">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary text-primary-foreground">
                  <Cpu className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="text-xl font-bold">Need Help or Custom Automation?</h2>
                  <p className="text-sm text-muted-foreground">
                    Built by Prit &mdash; Data Analyst, Power BI, Automation &amp; Agent Specialist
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
            </div>

            <a
              href="mailto:prit.analyst@gmail.com"
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-primary/30 bg-card px-5 py-3 text-sm font-semibold text-primary hover:bg-accent transition-colors shrink-0"
            >
              <Mail className="h-4 w-4" />
              prit.analyst@gmail.com
            </a>
          </div>
        </Card>
      </main>
    </div>
  );
}
