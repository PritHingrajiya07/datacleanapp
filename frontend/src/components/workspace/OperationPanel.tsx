import { AlertCircle, Check, Eye, Layers } from "lucide-react";
import * as React from "react";

import { Badge, Button, Input, Select } from "@/components/ui/primitives";
import { ColumnPicker } from "@/components/workspace/ColumnPicker";
import type { OperationMeta } from "@/data/operationsCatalog";
import type { ColumnSchema, PreviewDiffResponse } from "@/types/dataset";

interface OperationPanelProps {
  operation: OperationMeta;
  columns: ColumnSchema[];
  busy: boolean;
  applyVersion: number;
  previewDiff: PreviewDiffResponse | null;
  onPreview: (selectedCols: string[], params: Record<string, unknown>) => Promise<void>;
  onApply: (selectedCols: string[], params: Record<string, unknown>) => Promise<void>;
  /** Number of sheets in the uploaded workbook (1 for CSV). */
  sheetCount: number;
  onQuickCleanAllSheets: (autoFix: boolean) => void;
}

export function OperationPanel({
  operation,
  columns,
  busy,
  applyVersion,
  previewDiff,
  onPreview,
  onApply,
  sheetCount,
  onQuickCleanAllSheets,
}: OperationPanelProps) {
  const [selectedCols, setSelectedCols] = React.useState<string[]>([]);
  const [validationError, setValidationError] = React.useState<string | null>(null);

  // Operation-specific parameter state with sensible defaults
  const [separator, setSeparator] = React.useState(" ");
  const [newColumn, setNewColumn] = React.useState("");
  const [dropSource, setDropSource] = React.useState(false);

  const [delimiter, setDelimiter] = React.useState(",");
  const [leftColumn, setLeftColumn] = React.useState("Part_1");
  const [rightColumn, setRightColumn] = React.useState("Part_2");

  const [dateFormat, setDateFormat] = React.useState("YYYY-MM-DD");
  const [customDateFormat, setCustomDateFormat] = React.useState("DD-MMM-YYYY");

  const [currency, setCurrency] = React.useState("$");
  const [customCurrency, setCustomCurrency] = React.useState("CHF");
  const [decimals, setDecimals] = React.useState(2);
  const [thousandsSep, setThousandsSep] = React.useState(true);

  const [caseMode, setCaseMode] = React.useState("title");
  const [roundMode, setRoundMode] = React.useState("numeric");

  const [missingStrategy, setMissingStrategy] = React.useState("blank");
  const [customMissing, setCustomMissing] = React.useState("");

  const [dupKeep, setDupKeep] = React.useState("first");

  const [findText, setFindText] = React.useState("");
  const [replaceText, setReplaceText] = React.useState("");
  const [exactMatch, setExactMatch] = React.useState(false);
  const [caseSensitive, setCaseSensitive] = React.useState(true);

  const [colAction, setColAction] = React.useState<"rename" | "drop">("rename");
  const [renameNewName, setRenameNewName] = React.useState("");

  const [headerStyle, setHeaderStyle] = React.useState("snake");

  const [dropEmptyRows, setDropEmptyRows] = React.useState(true);
  const [dropEmptyCols, setDropEmptyCols] = React.useState(true);

  const [specialMode, setSpecialMode] = React.useState("non_printable");
  const [customChars, setCustomChars] = React.useState("");

  const [filterAction, setFilterAction] = React.useState<"remove" | "keep">("remove");
  const [filterOperator, setFilterOperator] = React.useState("equals");
  const [filterValue, setFilterValue] = React.useState("");
  const [filterCaseSens, setFilterCaseSens] = React.useState(false);

  const [quickAutoFix, setQuickAutoFix] = React.useState(false);

  // Clear selected columns automatically when an operation is applied or switched
  React.useEffect(() => {
    setSelectedCols([]);
    setValidationError(null);
  }, [operation.id, applyVersion]);

  // Also drop stale column names if schema changed without incrementing applyVersion (e.g. Undo/Reset)
  React.useEffect(() => {
    const validSet = new Set(columns.map((c) => c.name));
    setSelectedCols((prev) => prev.filter((c) => validSet.has(c)));
  }, [columns]);

  const effectiveColumnMode =
    operation.id === "manage_columns"
      ? colAction === "rename"
        ? "single"
        : "multi"
      : operation.columnMode;

  const buildValidatedPayload = (): { cols: string[]; params: Record<string, unknown> } | null => {
    setValidationError(null);

    if (effectiveColumnMode === "single" && selectedCols.length !== 1) {
      setValidationError("Please select exactly 1 column.");
      return null;
    }
    if (effectiveColumnMode === "multi" && selectedCols.length === 0) {
      setValidationError("Please select at least 1 column.");
      return null;
    }
    if (effectiveColumnMode === "min2" && selectedCols.length < 2) {
      setValidationError("Please select at least 2 columns to merge.");
      return null;
    }

    switch (operation.id) {
      case "merge_columns": {
        if (!newColumn.trim()) {
          setValidationError("Please enter a name for the merged column.");
          return null;
        }
        return {
          cols: selectedCols,
          params: { separator, new_column: newColumn.trim(), drop_source: dropSource },
        };
      }
      case "split_column": {
        if (!delimiter) {
          setValidationError("Please enter a delimiter (e.g. ',' or ' ').");
          return null;
        }
        if (!leftColumn.trim() || !rightColumn.trim()) {
          setValidationError("Both new column names are required.");
          return null;
        }
        if (leftColumn.trim() === rightColumn.trim()) {
          setValidationError("The two new column names must be different.");
          return null;
        }
        return {
          cols: selectedCols,
          params: {
            delimiter,
            left_column: leftColumn.trim(),
            right_column: rightColumn.trim(),
            drop_source: dropSource,
          },
        };
      }
      case "standardize_dates": {
        const fmt = dateFormat === "custom" ? customDateFormat.trim() : dateFormat;
        if (!fmt) {
          setValidationError("Please enter a valid target date format.");
          return null;
        }
        return { cols: selectedCols, params: { date_format: fmt } };
      }
      case "format_currency": {
        const curr = currency === "custom" ? customCurrency.trim() : currency;
        if (!curr) {
          setValidationError("Please provide a currency symbol or code.");
          return null;
        }
        return {
          cols: selectedCols,
          params: { currency: curr, decimals, thousands_sep: thousandsSep },
        };
      }
      case "change_case":
        return { cols: selectedCols, params: { case_mode: caseMode } };
      case "round_decimals":
        return { cols: selectedCols, params: { mode: roundMode, decimals } };
      case "missing_values":
        return {
          cols: selectedCols,
          params: {
            strategy: missingStrategy,
            custom_value: missingStrategy === "custom" ? customMissing : null,
          },
        };
      case "remove_duplicates":
        return { cols: selectedCols, params: { keep: dupKeep } };
      case "find_replace": {
        if (!findText) {
          setValidationError("Please enter the text or value to find.");
          return null;
        }
        return {
          cols: selectedCols,
          params: {
            find_text: findText,
            replace_text: replaceText,
            exact_match: exactMatch,
            case_sensitive: caseSensitive,
          },
        };
      }
      case "manage_columns": {
        if (colAction === "rename") {
          if (!renameNewName.trim()) {
            setValidationError("Please enter the new column name.");
            return null;
          }
          return {
            cols: selectedCols,
            params: { action: "rename", new_name: renameNewName.trim() },
          };
        }
        if (selectedCols.length >= columns.length) {
          setValidationError("At least one column must remain in the dataset.");
          return null;
        }
        return { cols: selectedCols, params: { action: "drop" } };
      }
      case "clean_headers":
        return { cols: [], params: { style: headerStyle } };
      case "remove_empty":
        if (!dropEmptyRows && !dropEmptyCols) {
          setValidationError("Select at least one option (rows or columns).");
          return null;
        }
        return {
          cols: [],
          params: { drop_rows: dropEmptyRows, drop_cols: dropEmptyCols },
        };
      case "special_characters":
        if (specialMode === "custom_chars" && !customChars) {
          setValidationError("Enter the custom characters you want to remove.");
          return null;
        }
        return {
          cols: selectedCols,
          params: { mode: specialMode, custom_chars: customChars },
        };
      case "filter_rows":
        if (!filterValue.trim()) {
          setValidationError("Please enter a comparison value.");
          return null;
        }
        return {
          cols: selectedCols,
          params: {
            action: filterAction,
            operator: filterOperator,
            value: filterValue,
            case_sensitive: filterCaseSens,
          },
        };
      case "quick_clean_all":
        return { cols: [], params: { auto_fix: quickAutoFix } };
      default:
        return { cols: selectedCols, params: {} };
    }
  };

  const handlePreviewClick = async () => {
    const payload = buildValidatedPayload();
    if (!payload) return;
    await onPreview(payload.cols, payload.params);
  };

  const handleApplyClick = async () => {
    const payload = buildValidatedPayload();
    if (!payload) return;
    await onApply(payload.cols, payload.params);
  };

  return (
    <aside
      aria-label="Operation settings"
      className="flex h-full w-full flex-col border-l border-border bg-card"
    >
      <div className="flex-1 overflow-y-auto overscroll-contain text-sm">
        <div className="border-b border-border p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-foreground">{operation.name}</h2>
            <Badge variant="accent">{operation.group}</Badge>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            {operation.helpText}
          </p>
        </div>

        <div className="p-4 sm:p-5 space-y-5">
        {operation.id === "manage_columns" && (
          <div className="space-y-2">
            <label className="text-sm font-semibold text-foreground">Action</label>
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant={colAction === "rename" ? "primary" : "outline"}
                size="sm"
                onClick={() => {
                  setColAction("rename");
                  setSelectedCols((prev) => prev.slice(0, 1));
                }}
              >
                Rename Column
              </Button>
              <Button
                variant={colAction === "drop" ? "primary" : "outline"}
                size="sm"
                onClick={() => setColAction("drop")}
              >
                Drop Column(s)
              </Button>
            </div>
          </div>
        )}

        {effectiveColumnMode !== "none" && (
          <ColumnPicker
            columns={columns}
            selected={selectedCols}
            onChange={setSelectedCols}
            mode={effectiveColumnMode}
            validKinds={operation.validKinds}
          />
        )}

        {/* Operation-specific settings */}
        {operation.id === "merge_columns" && (
          <div className="space-y-3 border-t border-border pt-3">
            <div className="space-y-1.5">
              <label htmlFor="merge-sep" className="text-sm font-semibold">
                Separator
              </label>
              <Input
                id="merge-sep"
                value={separator}
                onChange={(e) => setSeparator(e.target.value)}
                placeholder="Space, comma, hyphen..."
              />
              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: "Space", val: " " },
                  { label: "Comma (, )", val: ", " },
                  { label: "Hyphen (-)", val: "-" },
                  { label: "Underscore (_)", val: "_" },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setSeparator(preset.val)}
                    className="rounded border border-border px-2 py-0.5 text-[11px] hover:bg-muted"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="merge-new-col" className="text-sm font-semibold">
                New Column Name
              </label>
              <Input
                id="merge-new-col"
                value={newColumn}
                onChange={(e) => setNewColumn(e.target.value)}
                placeholder="e.g., Full Name"
              />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={dropSource}
                onChange={(e) => setDropSource(e.target.checked)}
                className="rounded border-input"
              />
              Remove original source columns after merging
            </label>
          </div>
        )}

        {operation.id === "split_column" && (
          <div className="space-y-3 border-t border-border pt-3">
            <div className="space-y-1.5">
              <label htmlFor="split-delim" className="text-sm font-semibold">
                Delimiter (splits on first match)
              </label>
              <Input
                id="split-delim"
                value={delimiter}
                onChange={(e) => setDelimiter(e.target.value)}
                placeholder="e.g., , or space or -"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label htmlFor="split-left" className="text-sm font-semibold">
                  First Column Name
                </label>
                <Input
                  id="split-left"
                  value={leftColumn}
                  onChange={(e) => setLeftColumn(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="split-right" className="text-sm font-semibold">
                  Second Column Name
                </label>
                <Input
                  id="split-right"
                  value={rightColumn}
                  onChange={(e) => setRightColumn(e.target.value)}
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={dropSource}
                onChange={(e) => setDropSource(e.target.checked)}
                className="rounded border-input"
              />
              Remove original column after splitting
            </label>
          </div>
        )}

        {operation.id === "standardize_dates" && (
          <div className="space-y-3 border-t border-border pt-3">
            <div className="space-y-1.5">
              <label htmlFor="date-fmt" className="text-sm font-semibold">
                Target Date Format
              </label>
              <Select
                id="date-fmt"
                value={dateFormat}
                onChange={(e) => setDateFormat(e.target.value)}
              >
                <option value="YYYY-MM-DD">YYYY-MM-DD (2024-01-15)</option>
                <option value="DD-MM-YYYY">DD-MM-YYYY (15-01-2024)</option>
                <option value="MM/DD/YYYY">MM/DD/YYYY (01/15/2024)</option>
                <option value="DD-MMM-YYYY">DD-MMM-YYYY (15-Jan-2024)</option>
                <option value="YYYY/MM/DD">YYYY/MM/DD (2024/01/15)</option>
                <option value="custom">Custom format...</option>
              </Select>
            </div>
            {dateFormat === "custom" && (
              <div className="space-y-1">
                <label htmlFor="custom-date-fmt" className="text-sm font-semibold">
                  Custom Date Pattern
                </label>
                <Input
                  id="custom-date-fmt"
                  value={customDateFormat}
                  onChange={(e) => setCustomDateFormat(e.target.value)}
                  placeholder="e.g. DD/MM/YYYY or %Y-%m-%d"
                />
              </div>
            )}
          </div>
        )}

        {operation.id === "format_currency" && (
          <div className="space-y-3 border-t border-border pt-3">
            <div className="space-y-1.5">
              <label htmlFor="currency-sel" className="text-sm font-semibold">
                Currency Symbol or Code
              </label>
              <Select
                id="currency-sel"
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
              >
                <option value="$">$ (Dollar)</option>
                <option value="₹">₹ (Rupee)</option>
                <option value="€">€ (Euro)</option>
                <option value="£">£ (Pound)</option>
                <option value="USD">USD</option>
                <option value="INR">INR</option>
                <option value="custom">Custom...</option>
              </Select>
            </div>
            {currency === "custom" && (
              <Input
                aria-label="Custom currency symbol or code"
                value={customCurrency}
                onChange={(e) => setCustomCurrency(e.target.value)}
                placeholder="e.g., CHF, AED, ¥"
              />
            )}
            <div className="grid grid-cols-2 gap-2 items-center">
              <div className="space-y-1">
                <label htmlFor="curr-dec" className="text-sm font-semibold">
                  Decimals
                </label>
                <Input
                  id="curr-dec"
                  type="number"
                  min={0}
                  max={6}
                  value={decimals}
                  onChange={(e) => setDecimals(Math.max(0, Math.min(6, Number(e.target.value) || 0)))}
                />
              </div>
              <label className="mt-5 flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={thousandsSep}
                  onChange={(e) => setThousandsSep(e.target.checked)}
                />
                1,000 commas
              </label>
            </div>
          </div>
        )}

        {operation.id === "change_case" && (
          <div className="space-y-1.5 border-t border-border pt-3">
            <label htmlFor="case-mode" className="text-sm font-semibold">
              Target Case
            </label>
            <Select id="case-mode" value={caseMode} onChange={(e) => setCaseMode(e.target.value)}>
              <option value="upper">UPPERCASE</option>
              <option value="lower">lowercase</option>
              <option value="title">Title Case</option>
              <option value="camel">camelCase</option>
              <option value="sentence">Sentence case</option>
            </Select>
          </div>
        )}

        {operation.id === "round_decimals" && (
          <div className="space-y-3 border-t border-border pt-3">
            <div className="space-y-1.5">
              <label htmlFor="round-mode" className="text-sm font-semibold">
                Rounding Mode
              </label>
              <Select id="round-mode" value={roundMode} onChange={(e) => setRoundMode(e.target.value)}>
                <option value="numeric">Numeric decimals (Float64)</option>
                <option value="fixed_text">Fixed decimal text (e.g., 12.50)</option>
                <option value="integer">Whole number (Int64)</option>
              </Select>
            </div>
            {roundMode !== "integer" && (
              <div className="space-y-1">
                <label htmlFor="round-dec" className="text-sm font-semibold">
                  Decimal Places (0-10)
                </label>
                <Input
                  id="round-dec"
                  type="number"
                  min={0}
                  max={10}
                  value={decimals}
                  onChange={(e) => setDecimals(Math.max(0, Math.min(10, Number(e.target.value) || 0)))}
                />
              </div>
            )}
          </div>
        )}

        {operation.id === "missing_values" && (
          <div className="space-y-3 border-t border-border pt-3">
            <div className="space-y-1.5">
              <label htmlFor="missing-strat" className="text-sm font-semibold">
                Strategy
              </label>
              <Select
                id="missing-strat"
                value={missingStrategy}
                onChange={(e) => setMissingStrategy(e.target.value)}
              >
                <option value="blank">Replace with Blank (&apos;&apos;)</option>
                <option value="zero">Replace with Zero (0)</option>
                <option value="mean">Replace with Mean (numeric)</option>
                <option value="median">Replace with Median (numeric)</option>
                <option value="mode">Replace with Mode (most frequent)</option>
                <option value="custom">Replace with Custom Value</option>
                <option value="drop_rows">Drop rows containing missing values</option>
              </Select>
            </div>
            {missingStrategy === "custom" && (
              <div className="space-y-1">
                <label htmlFor="missing-custom" className="text-sm font-semibold">
                  Custom Replacement Value
                </label>
                <Input
                  id="missing-custom"
                  value={customMissing}
                  onChange={(e) => setCustomMissing(e.target.value)}
                  placeholder="e.g., Unknown or 0"
                />
              </div>
            )}
          </div>
        )}

        {operation.id === "remove_duplicates" && (
          <div className="space-y-1.5 border-t border-border pt-3">
            <label htmlFor="dup-keep" className="text-sm font-semibold">
              Which Occurrence to Keep
            </label>
            <Select id="dup-keep" value={dupKeep} onChange={(e) => setDupKeep(e.target.value)}>
              <option value="first">Keep first occurrence</option>
              <option value="last">Keep last occurrence</option>
            </Select>
          </div>
        )}

        {operation.id === "find_replace" && (
          <div className="space-y-3 border-t border-border pt-3">
            <div className="space-y-1">
              <label htmlFor="fr-find" className="text-sm font-semibold">
                Find Text
              </label>
              <Input
                id="fr-find"
                value={findText}
                onChange={(e) => setFindText(e.target.value)}
                placeholder="Value or substring to find"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="fr-replace" className="text-sm font-semibold">
                Replace With
              </label>
              <Input
                id="fr-replace"
                value={replaceText}
                onChange={(e) => setReplaceText(e.target.value)}
                placeholder="Leave empty for blank"
              />
            </div>
            <div className="space-y-2 text-sm">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={exactMatch}
                  onChange={(e) => setExactMatch(e.target.checked)}
                />
                Match entire cell only
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={caseSensitive}
                  onChange={(e) => setCaseSensitive(e.target.checked)}
                />
                Case-sensitive match
              </label>
            </div>
          </div>
        )}

        {operation.id === "manage_columns" && colAction === "rename" && (
          <div className="space-y-1.5 border-t border-border pt-3">
            <label htmlFor="rename-new" className="text-sm font-semibold">
              New Column Name
            </label>
            <Input
              id="rename-new"
              value={renameNewName}
              onChange={(e) => setRenameNewName(e.target.value)}
              placeholder="Enter new column name"
            />
          </div>
        )}

        {operation.id === "clean_headers" && (
          <div className="space-y-1.5 border-t border-border pt-3">
            <label htmlFor="header-style" className="text-sm font-semibold">
              Header Naming Style
            </label>
            <Select
              id="header-style"
              value={headerStyle}
              onChange={(e) => setHeaderStyle(e.target.value)}
            >
              <option value="snake">snake_case (order_date)</option>
              <option value="trim">Trim spaces only</option>
              <option value="title">Title Case (Order Date)</option>
              <option value="lower">lowercase (order date)</option>
              <option value="upper">UPPERCASE (ORDER DATE)</option>
            </Select>
          </div>
        )}

        {operation.id === "remove_empty" && (
          <div className="space-y-2.5 border-t border-border pt-3 text-sm">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={dropEmptyRows}
                onChange={(e) => setDropEmptyRows(e.target.checked)}
              />
              Remove completely empty / whitespace-only rows
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={dropEmptyCols}
                onChange={(e) => setDropEmptyCols(e.target.checked)}
              />
              Remove completely empty / whitespace-only columns
            </label>
          </div>
        )}

        {operation.id === "special_characters" && (
          <div className="space-y-3 border-t border-border pt-3">
            <div className="space-y-1.5">
              <label htmlFor="special-mode" className="text-sm font-semibold">
                Cleaning Mode
              </label>
              <Select
                id="special-mode"
                value={specialMode}
                onChange={(e) => setSpecialMode(e.target.value)}
              >
                <option value="non_printable">Remove line breaks &amp; control chars</option>
                <option value="punctuation">Remove punctuation</option>
                <option value="alphanumeric">Keep letters, numbers &amp; spaces only</option>
                <option value="digits_only">Keep digits (0-9) only</option>
                <option value="letters_only">Keep letters &amp; spaces only</option>
                <option value="custom_chars">Remove custom characters</option>
              </Select>
            </div>
            {specialMode === "custom_chars" && (
              <Input
                aria-label="Custom characters to remove"
                value={customChars}
                onChange={(e) => setCustomChars(e.target.value)}
                placeholder="e.g., #$*@"
              />
            )}
          </div>
        )}

        {operation.id === "filter_rows" && (
          <div className="space-y-3 border-t border-border pt-3">
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label htmlFor="filter-act" className="text-sm font-semibold">
                  Action
                </label>
                <Select
                  id="filter-act"
                  value={filterAction}
                  onChange={(e) => setFilterAction(e.target.value as "remove" | "keep")}
                >
                  <option value="remove">Remove matching</option>
                  <option value="keep">Keep matching</option>
                </Select>
              </div>
              <div className="space-y-1">
                <label htmlFor="filter-op" className="text-sm font-semibold">
                  Operator
                </label>
                <Select
                  id="filter-op"
                  value={filterOperator}
                  onChange={(e) => setFilterOperator(e.target.value)}
                >
                  <option value="equals">Equals</option>
                  <option value="not_equals">Not equals</option>
                  <option value="contains">Contains</option>
                  <option value="not_contains">Does not contain</option>
                  <option value="gt">Greater than (&gt;)</option>
                  <option value="gte">&gt;=</option>
                  <option value="lt">Less than (&lt;)</option>
                  <option value="lte">&lt;=</option>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <label htmlFor="filter-val" className="text-sm font-semibold">
                Comparison Value
              </label>
              <Input
                id="filter-val"
                value={filterValue}
                onChange={(e) => setFilterValue(e.target.value)}
                placeholder="Value to match"
              />
            </div>
            {["equals", "not_equals", "contains", "not_contains"].includes(filterOperator) && (
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={filterCaseSens}
                  onChange={(e) => setFilterCaseSens(e.target.checked)}
                />
                Case-sensitive comparison
              </label>
            )}
          </div>
        )}

        {operation.id === "quick_clean_all" && (
          <div className="space-y-3 rounded-lg border border-border bg-muted/40 p-3.5 text-sm">
            <p className="font-semibold text-foreground">Pipeline steps:</p>
            <ol className="list-decimal pl-4 space-y-1 text-muted-foreground">
              <li>Remove empty rows and empty columns</li>
              <li>Clean headers to snake_case &amp; disambiguate duplicates</li>
              <li>Trim whitespace across all text columns</li>
              <li>Remove exact duplicate rows</li>
            </ol>
            <label className="flex items-center gap-2 pt-1 font-medium text-foreground">
              <input
                type="checkbox"
                checked={quickAutoFix}
                onChange={(e) => setQuickAutoFix(e.target.checked)}
              />
              Also run Auto-Fix Data Types &amp; Formatting
            </label>
            {sheetCount > 1 && (
              <div className="space-y-2 border-t border-border pt-3">
                <p className="text-xs text-muted-foreground">
                  This workbook has {sheetCount} sheets. Preview and Apply below clean only the sheet that is open.
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full"
                  disabled={busy}
                  onClick={() => onQuickCleanAllSheets(quickAutoFix)}
                >
                  <Layers className="h-4 w-4" />
                  Quick Clean all {sheetCount} sheets
                </Button>
              </div>
            )}
          </div>
        )}

        {validationError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
          >
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{validationError}</span>
          </div>
        )}

        {previewDiff && previewDiff.operation === operation.id && (
          <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3.5 text-sm space-y-1">
            <p className="font-semibold text-emerald-800 dark:text-emerald-300">
              Preview Impact
            </p>
            <p className="text-foreground">
              {previewDiff.cells_affected.toLocaleString()} cell(s) &bull;{" "}
              {previewDiff.rows_affected.toLocaleString()} row(s) &bull;{" "}
              {previewDiff.columns_affected} column(s)
            </p>
            {(previewDiff.rows_delta !== 0 || previewDiff.cols_delta !== 0) && (
              <p className="text-muted-foreground">
                Rows: {previewDiff.rows_delta >= 0 ? `+${previewDiff.rows_delta}` : previewDiff.rows_delta} &bull; Columns:{" "}
                {previewDiff.cols_delta >= 0 ? `+${previewDiff.cols_delta}` : previewDiff.cols_delta}
              </p>
            )}
            {previewDiff.note && <p className="text-muted-foreground">{previewDiff.note}</p>}
          </div>
        )}
        </div>
      </div>

      <div className="border-t border-border p-4 flex items-center gap-2.5">
        <Button
          variant="outline"
          size="md"
          className="flex-1"
          disabled={busy}
          onClick={() => void handlePreviewClick()}
        >
          <Eye className="h-4 w-4" />
          Preview Changes
        </Button>
        <Button
          variant="primary"
          size="md"
          className="flex-1"
          disabled={busy}
          onClick={() => void handleApplyClick()}
        >
          <Check className="h-4 w-4" />
          Apply
        </Button>
      </div>
    </aside>
  );
}
