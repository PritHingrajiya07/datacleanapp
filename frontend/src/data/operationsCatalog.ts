import type { ColumnKind } from "@/types/dataset";

export type OperationGroup =
  | "Quick"
  | "Text & Structure"
  | "Dates & Numbers"
  | "Rows & Columns";

export type ColumnSelectionMode = "none" | "single" | "multi" | "min2" | "optional_multi";

export interface OperationMeta {
  id: string;
  name: string;
  group: OperationGroup;
  shortDesc: string;
  helpText: string;
  columnMode: ColumnSelectionMode;
  validKinds?: ColumnKind[];
  beforeExample: string;
  afterExample: string;
}

export const OPERATIONS_CATALOG: OperationMeta[] = [
  {
    id: "quick_clean_all",
    name: "Quick Clean All",
    group: "Quick",
    shortDesc: "1-click empty removal, headers, trim & duplicates",
    helpText:
      "Runs a fast pipeline in sequence: removes empty rows/columns, converts headers to snake_case, trims whitespace across text columns, removes exact duplicate rows, and optionally runs Auto-Fix Data Types.",
    columnMode: "none",
    beforeExample: "Messy headers, blank rows, '  alice  ', duplicate rows",
    afterExample: "snake_case headers, no blank rows, 'alice', unique rows",
  },
  {
    id: "trim_whitespace",
    name: "Trim Whitespace",
    group: "Text & Structure",
    shortDesc: "Remove leading, trailing & extra spaces",
    helpText:
      "Removes leading/trailing whitespace and collapses multiple internal spaces into a single space while keeping missing values intact.",
    columnMode: "multi",
    validKinds: ["text", "unknown"],
    beforeExample: "\"  alice   smith  \"",
    afterExample: "\"alice smith\"",
  },
  {
    id: "change_case",
    name: "Change Case",
    group: "Text & Structure",
    shortDesc: "UPPER, lower, Title, camelCase, Sentence",
    helpText:
      "Converts text values in the selected column into UPPERCASE, lowercase, Title Case, camelCase, or Sentence case.",
    columnMode: "single",
    validKinds: ["text", "unknown"],
    beforeExample: "\"maria   elena\"",
    afterExample: "\"Maria Elena\" (Title Case) or \"mariaElena\" (camelCase)",
  },
  {
    id: "special_characters",
    name: "Special Characters",
    group: "Text & Structure",
    shortDesc: "Strip control chars, punctuation, or keep digits",
    helpText:
      "Removes line breaks/control characters or punctuation, strips custom characters, or keeps only digits (great for phone numbers) or letters.",
    columnMode: "single",
    validKinds: ["text", "unknown"],
    beforeExample: "\"(555) 123-4567\"",
    afterExample: "\"5551234567\" (Digits only)",
  },
  {
    id: "merge_columns",
    name: "Merge Columns",
    group: "Text & Structure",
    shortDesc: "Join 2+ columns with a custom separator",
    helpText:
      "Combines two or more columns in order into a new named column using your separator. Missing cells are skipped cleanly.",
    columnMode: "min2",
    beforeExample: "First: \"Alice\" | Last: \"Smith\"",
    afterExample: "Full Name: \"Alice Smith\"",
  },
  {
    id: "split_column",
    name: "Split Column",
    group: "Text & Structure",
    shortDesc: "Split 1 column into 2 named columns",
    helpText:
      "Splits a single column on the first occurrence of your delimiter into two new columns placed right next to the source.",
    columnMode: "single",
    validKinds: ["text", "unknown"],
    beforeExample: "City_Country: \"new york , usa\"",
    afterExample: "City: \"new york\" | Country: \"usa\"",
  },
  {
    id: "standardize_dates",
    name: "Standardize Dates",
    group: "Dates & Numbers",
    shortDesc: "Convert mixed dates to a single format",
    helpText:
      "Parses mixed date strings (like YYYY-MM-DD, DD/MM/YYYY, DD-MMM-YYYY) and formats them uniformly.",
    columnMode: "single",
    beforeExample: "\"25/02/2024\", \"04-Mar-2024\", \"May 12, 2024\"",
    afterExample: "\"2024-02-25\", \"2024-03-04\", \"2024-05-12\"",
  },
  {
    id: "format_currency",
    name: "Format Currency",
    group: "Dates & Numbers",
    shortDesc: "Clean numbers & apply $, ₹, €, USD",
    helpText:
      "Strips existing currency symbols/codes, commas, and accounting parentheses (e.g. (120.50) -> -120.50), then applies your chosen currency symbol or code.",
    columnMode: "single",
    beforeExample: "\"$1,250.5\", \"EUR 450\", \"(120.50)\"",
    afterExample: "\"$1,250.50\", \"$450.00\", \"-$120.50\"",
  },
  {
    id: "round_decimals",
    name: "Round Decimals",
    group: "Dates & Numbers",
    shortDesc: "Round to N decimals or whole Int64",
    helpText:
      "Rounds numeric values in the selected column to chosen decimal places (as Float64 or fixed-decimal text with trailing zeros) or converts to whole Int64 integers.",
    columnMode: "single",
    beforeExample: "\"12.345\", \"9.5\"",
    afterExample: "12.35, 9.50 (2 decimals) or 12, 10 (Int64)",
  },
  {
    id: "auto_fix",
    name: "Auto-Fix Data Types",
    group: "Dates & Numbers",
    shortDesc: "Smart types, emails, names & code preservation",
    helpText:
      "Inspects column names and values to convert integers (Int64), floats (Float64), booleans, datetimes, lowercase emails, Title Case names/locations, while preserving codes and zip codes as text.",
    columnMode: "multi",
    beforeExample: "Email: \" ALICE@X.COM \" | Zip: \"00501\" | Active: \"yes\"",
    afterExample: "\"alice@x.com\" | \"00501\" (text) | True (boolean)",
  },
  {
    id: "missing_values",
    name: "Missing Values",
    group: "Rows & Columns",
    shortDesc: "Fill blank/0/mean/median/mode/custom or drop",
    helpText:
      "Fills missing/NA values in the selected column with blank text, 0, column mean/median/mode, or a custom value—or drops rows containing missing values.",
    columnMode: "single",
    beforeExample: "Discount: 10.5, <missing>, 5.5",
    afterExample: "Discount: 10.5, 8.0, 5.5 (filled with Mean)",
  },
  {
    id: "remove_duplicates",
    name: "Remove Duplicates",
    group: "Rows & Columns",
    shortDesc: "Deduplicate across all or selected columns",
    helpText:
      "Removes duplicate rows matching across all columns (or selected key columns), keeping either the first or last occurrence.",
    columnMode: "optional_multi",
    beforeExample: "2 identical rows for alice@example.com",
    afterExample: "1 unique row kept (First or Last)",
  },
  {
    id: "find_replace",
    name: "Find & Replace",
    group: "Rows & Columns",
    shortDesc: "Exact cell or substring replacement",
    helpText:
      "Replaces matching text in the selected column, supporting whole-cell or partial substring matching and case sensitivity.",
    columnMode: "single",
    beforeExample: "Country: \"usa\", \"uk\"",
    afterExample: "Country: \"United States\", \"uk\"",
  },
  {
    id: "manage_columns",
    name: "Rename or Drop Columns",
    group: "Rows & Columns",
    shortDesc: "Rename one column or drop selected columns",
    helpText:
      "Renames a column (preventing duplicate names) or removes unwanted columns after confirmation.",
    columnMode: "multi",
    beforeExample: "Columns: First Name, TempNotes",
    afterExample: "Columns: given_name (TempNotes removed)",
  },
  {
    id: "clean_headers",
    name: "Clean Headers",
    group: "Rows & Columns",
    shortDesc: "Trim, snake_case, Title, lower, UPPER + dedupe",
    helpText:
      "Normalizes all column names using your selected naming style and automatically disambiguates any duplicate resulting headers.",
    columnMode: "none",
    beforeExample: "\" First Name \", \"Order Date\"",
    afterExample: "\"first_name\", \"order_date\"",
  },
  {
    id: "remove_empty",
    name: "Remove Empty Rows/Cols",
    group: "Rows & Columns",
    shortDesc: "Drop blank & whitespace-only rows or columns",
    helpText:
      "Removes completely empty rows and/or columns, treating whitespace-only cells as blank.",
    columnMode: "none",
    beforeExample: "Row 9: all blanks | Col 'Notes': all blanks",
    afterExample: "Empty rows and empty columns removed",
  },
  {
    id: "filter_rows",
    name: "Filter Rows",
    group: "Rows & Columns",
    shortDesc: "Remove or keep rows by condition",
    helpText:
      "Removes or keeps rows where a target column matches equals, contains, >, >=, <, or <=.",
    columnMode: "single",
    beforeExample: "Status: active, cancelled, active",
    afterExample: "Status: active, active (where Status equals 'cancelled' removed)",
  },
];

export const OPERATION_GROUPS: OperationGroup[] = [
  "Quick",
  "Text & Structure",
  "Dates & Numbers",
  "Rows & Columns",
];
