import { Moon, Sun } from "lucide-react";

import type { ThemeMode } from "@/hooks/useTheme";
import { cn } from "@/lib/utils";

interface ThemeSwitcherProps {
  themeMode: ThemeMode;
  onChange: (mode: ThemeMode) => void;
  compact?: boolean;
}

const OPTIONS: Array<{ mode: ThemeMode; label: string; icon: typeof Sun }> = [
  { mode: "light", label: "Light", icon: Sun },
  { mode: "dark", label: "Dark", icon: Moon },
];

export function ThemeSwitcher({ themeMode, onChange, compact = false }: ThemeSwitcherProps) {
  if (compact) {
    const nextMode: ThemeMode = themeMode === "dark" ? "light" : "dark";
    const Icon = themeMode === "dark" ? Sun : Moon;
    const label = themeMode === "dark" ? "Light" : "Dark";
    return (
      <button
        type="button"
        onClick={() => onChange(nextMode)}
        aria-label={`Switch to ${nextMode} theme`}
        title={`Switch to ${nextMode} theme`}
        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted shrink-0"
      >
        <Icon className="h-3.5 w-3.5 shrink-0" />
        <span className="hidden sm:inline">{label}</span>
      </button>
    );
  }

  return (
    <div
      role="group"
      aria-label="Color theme setting"
      className="inline-flex items-center rounded-lg border border-border bg-muted/60 p-0.5"
    >
      {OPTIONS.map(({ mode, label, icon: Icon }) => {
        const active = themeMode === mode;
        return (
          <button
            key={mode}
            type="button"
            onClick={() => onChange(mode)}
            aria-pressed={active}
            aria-label={`${label} theme`}
            title={`Switch to ${label} theme`}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors",
              active
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
              compact && "px-2",
            )}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
            <span className={compact ? "hidden md:inline" : "inline"}>{label}</span>
          </button>
        );
      })}
    </div>
  );
}
