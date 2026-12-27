"""Core DataFrame cleaning and transformation functions."""

from __future__ import annotations

import re
import string
from dataclasses import dataclass
from typing import Iterable, Literal

import pandas as pd


_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
_CODE_NAME_HINTS = (
    "zip",
    "postal",
    "pincode",
    "pin_code",
    "phone",
    "mobile",
    "tel",
    "fax",
    "ssn",
    "sku",
    "code",
    "iban",
    "account",
    "card",
)
_EMAIL_NAME_HINTS = ("email", "e-mail", "e_mail", "mail")
_NAME_TEXT_HINTS = (
    "name",
    "first",
    "last",
    "full_name",
    "city",
    "state",
    "country",
    "region",
    "address",
    "street",
    "title",
    "category",
    "department",
    "company",
)
_DATE_NAME_HINTS = (
    "date",
    "dob",
    "birth",
    "created",
    "updated",
    "joined",
    "timestamp",
    "time",
)
_BOOL_NAME_HINTS = ("is_", "has_", "can_", "active", "enabled", "verified", "flag", "bool")
_CURRENCY_NAME_HINTS = ("price", "cost", "amount", "salary", "revenue", "total", "fee", "budget")

_BOOL_TRUE = {"true", "yes", "y", "t", "1"}
_BOOL_FALSE = {"false", "no", "n", "f", "0"}

# Ordered longest-first so YYYY matches before YY and MMMM before MMM/MM.
_DATE_TOKEN_MAP = [
    ("MMMM", "%B"),
    ("mmmm", "%B"),
    ("MMM", "%b"),
    ("mmm", "%b"),
    ("YYYY", "%Y"),
    ("yyyy", "%Y"),
    ("YY", "%y"),
    ("yy", "%y"),
    ("MM", "%m"),
    ("mm", "%m"),
    ("DD", "%d"),
    ("dd", "%d"),
    ("HH", "%H"),
    ("hh", "%H"),
    ("SS", "%S"),
    ("ss", "%S"),
]
_DATE_TOKEN_RE = re.compile(
    "|".join(re.escape(token) for token, _ in _DATE_TOKEN_MAP)
)
_DATE_TOKEN_LOOKUP = dict(_DATE_TOKEN_MAP)

_CURRENCY_STRIP_RE = re.compile(
    r"[\$\u20b9\u20ac\u00a3\u00a5\u20a9\s,]|"
    r"\b(?:USD|INR|EUR|GBP|JPY|AUD|CAD|CHF|CNY|SGD|AED)\b",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class OperationResult:
    """Summary of a cleaning operation."""

    dataframe: pd.DataFrame
    summary: str


def _is_missing(value: object) -> bool:
    """Return True if scalar value is null/NA/NaN."""
    if value is None:
        return True
    try:
        res = pd.isna(value)
        return bool(res) if isinstance(res, (bool,)) or hasattr(res, "__bool__") else False
    except (TypeError, ValueError):
        return False


def _collapse_spaces(value: object) -> object:
    """Trim leading/trailing spaces and collapse internal whitespace for string values."""
    if _is_missing(value):
        return pd.NA
    if isinstance(value, str):
        return " ".join(value.split())
    return value


def trim_whitespace(df: pd.DataFrame, columns: Iterable[str]) -> OperationResult:
    """Remove leading, trailing, and extra internal spaces from selected columns."""
    out = df.copy()
    col_list = list(columns)
    updated_cells = 0
    skipped_cols: list[str] = []

    for col in col_list:
        series = out[col]
        if pd.api.types.is_numeric_dtype(series) or pd.api.types.is_datetime64_any_dtype(series) or pd.api.types.is_bool_dtype(series):
            skipped_cols.append(col)
            continue

        new_values = []
        for val in series.tolist():
            cleaned = _collapse_spaces(val)
            if isinstance(val, str) and cleaned != val:
                updated_cells += 1
            new_values.append(cleaned)

        out[col] = pd.Series(new_values, index=out.index, dtype="object" if series.dtype == object else series.dtype)

    msg = f"Trimmed whitespace in {len(col_list) - len(skipped_cols)} column(s) ({updated_cells} value(s) modified)."
    if skipped_cols:
        msg += f" Skipped non-text column(s): {', '.join(skipped_cols)}."
    return OperationResult(out, msg)


def _scalar_to_join_text(value: object) -> str | None:
    """Convert non-missing scalar to clean string for merging, returning None if empty."""
    if _is_missing(value):
        return None
    if isinstance(value, float) and value.is_integer():
        text = str(int(value))
    else:
        text = str(value).strip()
    return text if text != "" else None


def merge_columns(
    df: pd.DataFrame,
    columns: list[str],
    separator: str,
    new_column: str,
    *,
    drop_source: bool = False,
) -> OperationResult:
    """Combine two or more columns into a single column using separator."""
    if len(columns) < 2:
        raise ValueError("Merging requires at least 2 columns.")
    target = new_column.strip()
    if not target:
        raise ValueError("New column name cannot be empty.")

    out = df.copy()
    merged_values: list[object] = []
    for row in out[columns].itertuples(index=False, name=None):
        parts = [txt for val in row if (txt := _scalar_to_join_text(val)) is not None]
        merged_values.append(separator.join(parts) if parts else pd.NA)

    out[target] = pd.Series(merged_values, index=out.index, dtype="string")

    if drop_source:
        to_drop = [c for c in columns if c != target]
        if to_drop:
            out = out.drop(columns=to_drop)

    action = f"Merged {', '.join(columns)} into '{target}' using separator {separator!r}."
    if drop_source:
        action += " Removed original columns."
    return OperationResult(out, action)


def split_column(
    df: pd.DataFrame,
    column: str,
    delimiter: str,
    left_column: str,
    right_column: str,
    *,
    drop_source: bool = False,
) -> OperationResult:
    """Split one column into two separate columns on the first occurrence of delimiter."""
    if delimiter == "":
        raise ValueError("Delimiter cannot be empty.")
    left_name = left_column.strip()
    right_name = right_column.strip()
    if not left_name or not right_name:
        raise ValueError("Both new column names must be non-empty.")
    if left_name == right_name:
        raise ValueError("The two new column names must be different.")

    out = df.copy()
    left_vals: list[object] = []
    right_vals: list[object] = []
    no_delim_count = 0

    for val in out[column].tolist():
        if _is_missing(val):
            left_vals.append(pd.NA)
            right_vals.append(pd.NA)
            continue

        text = str(val)
        if delimiter in text:
            first, second = text.split(delimiter, 1)
            left_vals.append(first.strip() if first.strip() else pd.NA)
            right_vals.append(second.strip() if second.strip() else pd.NA)
        else:
            no_delim_count += 1
            stripped = text.strip()
            left_vals.append(stripped if stripped else pd.NA)
            right_vals.append(pd.NA)

    # Insert right next to the source column for predictable column ordering
    insert_pos = list(out.columns).index(column) + 1
    for offset, (col_name, col_vals) in enumerate(
        ((left_name, left_vals), (right_name, right_vals))
    ):
        series = pd.Series(col_vals, index=out.index, dtype="string")
        if col_name in out.columns:
            out[col_name] = series
        else:
            out.insert(min(insert_pos + offset, len(out.columns)), col_name, series)

    if drop_source and column not in (left_name, right_name):
        out = out.drop(columns=[column])

    msg = f"Split '{column}' into '{left_name}' and '{right_name}' on {delimiter!r}."
    if no_delim_count:
        msg += f" ({no_delim_count} non-empty row(s) did not contain the delimiter.)"
    return OperationResult(out, msg)


def translate_date_format(user_format: str) -> str:
    """Convert human-friendly date tokens (e.g., YYYY-MM-DD) or strftime codes into strftime."""
    fmt = user_format.strip()
    if not fmt:
        raise ValueError("Date format cannot be empty.")
    if "%" in fmt:
        return fmt
    converted = _DATE_TOKEN_RE.sub(lambda m: _DATE_TOKEN_LOOKUP[m.group(0)], fmt)
    if "%" not in converted:
        raise ValueError(
            f"Unrecognized date format '{user_format}'. "
            "Use tokens like YYYY-MM-DD, DD-MM-YYYY, MM/DD/YYYY, DD-MMM-YYYY, or strftime codes like %Y-%m-%d."
        )
    return converted


def _parse_datetime_series(series: pd.Series) -> pd.Series:
    """Parse a Series of mixed strings, datetimes, or YYYYMMDD integers into datetimes."""
    if pd.api.types.is_datetime64_any_dtype(series):
        return series

    # Convert integer/float YYYYMMDD-style numbers cleanly to strings so pandas
    # doesn't interpret them as nanoseconds since Unix epoch.
    prepared = series.map(
        lambda v: pd.NA
        if _is_missing(v)
        else (str(int(v)) if isinstance(v, (int, float)) and float(v).is_integer() else str(v).strip())
    )
    try:
        return pd.to_datetime(prepared, format="mixed", errors="coerce")
    except TypeError:
        return pd.to_datetime(prepared, errors="coerce")


def standardize_dates(
    df: pd.DataFrame,
    columns: Iterable[str],
    date_format: str,
) -> OperationResult:
    """Convert values in selected columns into a uniform date string format."""
    strftime_fmt = translate_date_format(date_format)
    out = df.copy()
    col_list = list(columns)
    details: list[str] = []

    for col in col_list:
        raw_series = out[col]
        non_null_mask = ~raw_series.isna()
        if non_null_mask.sum() == 0:
            details.append(f"'{col}': empty column (no values to format)")
            continue

        parsed = _parse_datetime_series(raw_series)
        parsed_count = int((~parsed.isna()).sum())
        failed_count = int((non_null_mask & parsed.isna()).sum())

        formatted = parsed.dt.strftime(strftime_fmt)
        # Preserve original values that could not be parsed? Or set NaT -> pd.NA
        result_vals: list[object] = []
        for orig, fmt_val, was_parsed in zip(
            raw_series.tolist(), formatted.tolist(), (~parsed.isna()).tolist()
        ):
            if _is_missing(orig):
                result_vals.append(pd.NA)
            elif was_parsed:
                result_vals.append(fmt_val)
            else:
                result_vals.append(pd.NA)

        out[col] = pd.Series(result_vals, index=out.index, dtype="string")
        note = f"'{col}': {parsed_count} formatted"
        if failed_count:
            note += f", {failed_count} unparseable set to NA"
        details.append(note)

    return OperationResult(
        out,
        f"Standardized date format ({strftime_fmt}): " + "; ".join(details) + ".",
    )


def _parse_numeric_price(value: object) -> float | None:
    """Parse a currency/numeric value into float, returning None if unparseable."""
    if _is_missing(value):
        return None
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return float(value)

    text = str(value).strip()
    if not text:
        return None

    negative = False
    if text.startswith("(") and text.endswith(")"):
        negative = True
        text = text[1:-1].strip()

    cleaned = _CURRENCY_STRIP_RE.sub("", text).strip()
    if not cleaned:
        return None

    try:
        num = float(cleaned)
    except ValueError:
        return None

    return -num if negative else num


def format_currency(
    df: pd.DataFrame,
    columns: Iterable[str],
    currency: str,
    *,
    decimals: int = 2,
    thousands_sep: bool = True,
) -> OperationResult:
    """Clean numeric values in selected pricing columns and apply a currency symbol or code."""
    curr = currency.strip()
    if not curr:
        raise ValueError("Currency symbol or code cannot be empty.")
    if decimals < 0 or decimals > 6:
        raise ValueError("Decimals must be between 0 and 6.")

    is_alpha_code = curr.isalpha()
    out = df.copy()
    col_list = list(columns)
    details: list[str] = []

    for col in col_list:
        formatted_vals: list[object] = []
        converted_count = 0
        unparsed_count = 0

        for val in out[col].tolist():
            if _is_missing(val):
                formatted_vals.append(pd.NA)
                continue

            num = _parse_numeric_price(val)
            if num is None:
                unparsed_count += 1
                formatted_vals.append(val)
                continue

            converted_count += 1
            sign = "-" if num < 0 else ""
            abs_num = abs(num)
            num_fmt = f"{abs_num:,.{decimals}f}" if thousands_sep else f"{abs_num:.{decimals}f}"
            if is_alpha_code:
                formatted_vals.append(f"{sign}{curr} {num_fmt}")
            else:
                formatted_vals.append(f"{sign}{curr}{num_fmt}")

        out[col] = pd.Series(formatted_vals, index=out.index, dtype="string")
        note = f"'{col}': {converted_count} formatted"
        if unparsed_count:
            note += f", {unparsed_count} unparseable kept unchanged"
        details.append(note)

    return OperationResult(
        out,
        f"Formatted pricing with currency '{curr}': " + "; ".join(details) + ".",
    )


def _has_significant_leading_zero(values: list[str]) -> bool:
    """Return True if numeric-looking strings contain leading zeros like '00123'."""
    for v in values:
        stripped = v.strip().lstrip("+-")
        if len(stripped) > 1 and stripped.startswith("0") and stripped.isdigit():
            return True
    return False


def _try_parse_number(text: str, *, allow_currency: bool) -> float | None:
    """Try parsing text as a float, optionally stripping currency symbols."""
    candidate = text.strip()
    if not candidate:
        return None
    if allow_currency:
        return _parse_numeric_price(candidate)
    candidate = candidate.replace(",", "")
    try:
        return float(candidate)
    except ValueError:
        return None


def auto_fix_columns(df: pd.DataFrame, columns: Iterable[str]) -> OperationResult:
    """Automatically detect and convert selected columns to proper dtypes and formatting."""
    out = df.copy()
    col_list = list(columns)
    reports: list[str] = []

    for col in col_list:
        series = out[col]
        old_dtype = str(series.dtype)
        non_null = [v for v in series.tolist() if not _is_missing(v)]

        if not non_null:
            reports.append(f"'{col}': empty column (kept {old_dtype})")
            continue

        col_lower = col.lower()
        str_vals = [" ".join(str(v).split()) for v in non_null]

        # 1. Email detection
        email_matches = sum(1 for s in str_vals if _EMAIL_RE.match(s))
        if any(h in col_lower for h in _EMAIL_NAME_HINTS) or (
            email_matches / len(str_vals) >= 0.7
        ):
            out[col] = pd.Series(
                [pd.NA if _is_missing(v) else " ".join(str(v).split()).lower() for v in series.tolist()],
                index=out.index,
                dtype="string",
            )
            reports.append(f"'{col}': cleaned & lowercased emails (string)")
            continue

        # 2. Identifier / Phone / Zip / Code (preserve leading zeros as string)
        if any(h in col_lower for h in _CODE_NAME_HINTS) or _has_significant_leading_zero(str_vals):
            out[col] = pd.Series(
                [pd.NA if _is_missing(v) else " ".join(str(v).split()) for v in series.tolist()],
                index=out.index,
                dtype="string",
            )
            reports.append(f"'{col}': cleaned identifier/code text (string, leading zeros preserved)")
            continue

        # 3. Boolean detection
        lowered = [s.lower() for s in str_vals]
        has_alpha_bool = any(s in {"true", "false", "yes", "no", "y", "n", "t", "f"} for s in lowered)
        if all(s in _BOOL_TRUE | _BOOL_FALSE for s in lowered) and (
            has_alpha_bool or any(h in col_lower for h in _BOOL_NAME_HINTS)
        ):
            bool_vals: list[object] = []
            for v in series.tolist():
                if _is_missing(v):
                    bool_vals.append(pd.NA)
                else:
                    token = " ".join(str(v).split()).lower()
                    bool_vals.append(True if token in _BOOL_TRUE else False)
            out[col] = pd.Series(bool_vals, index=out.index, dtype="boolean")
            reports.append(f"'{col}': {old_dtype} -> boolean")
            continue

        # 4. Numeric detection (int or float)
        allow_curr = any(h in col_lower for h in _CURRENCY_NAME_HINTS)
        if pd.api.types.is_numeric_dtype(series):
            parsed_nums = [None if _is_missing(v) else float(v) for v in series.tolist()]
            num_success = len(non_null)
        else:
            parsed_nums = [
                None if _is_missing(v) else _try_parse_number(str(v), allow_currency=allow_curr)
                for v in series.tolist()
            ]
            num_success = sum(1 for n in parsed_nums if n is not None)

        if num_success / len(non_null) >= 0.85:
            valid_nums = [n for n in parsed_nums if n is not None]
            all_whole = bool(valid_nums) and all(n.is_integer() for n in valid_nums)
            if all_whole and not allow_curr:
                int_vals = [pd.NA if n is None else int(n) for n in parsed_nums]
                out[col] = pd.Series(int_vals, index=out.index, dtype="Int64")
                reports.append(f"'{col}': {old_dtype} -> Int64")
            else:
                float_vals = [pd.NA if n is None else float(n) for n in parsed_nums]
                out[col] = pd.Series(float_vals, index=out.index, dtype="Float64")
                reports.append(f"'{col}': {old_dtype} -> Float64")
            continue

        # 5. Date/Datetime detection
        if pd.api.types.is_datetime64_any_dtype(series) or any(h in col_lower for h in _DATE_NAME_HINTS):
            parsed_dates = _parse_datetime_series(series)
            date_success = int((~parsed_dates.isna()).sum())
            if date_success / len(non_null) >= 0.7:
                out[col] = parsed_dates
                reports.append(f"'{col}': {old_dtype} -> datetime64[ns]")
                continue
        else:
            # Also try date parsing when values don't look like plain words
            parsed_dates = _parse_datetime_series(series)
            date_success = int((~parsed_dates.isna()).sum())
            if date_success / len(non_null) >= 0.85:
                out[col] = parsed_dates
                reports.append(f"'{col}': {old_dtype} -> datetime64[ns]")
                continue

        # 6. Name / Location / Title Case text
        if any(h in col_lower for h in _NAME_TEXT_HINTS):
            out[col] = pd.Series(
                [pd.NA if _is_missing(v) else " ".join(str(v).split()).title() for v in series.tolist()],
                index=out.index,
                dtype="string",
            )
            reports.append(f"'{col}': cleaned & converted to Title Case (string)")
            continue

        # 7. Default clean string
        out[col] = pd.Series(
            [pd.NA if _is_missing(v) else " ".join(str(v).split()) for v in series.tolist()],
            index=out.index,
            dtype="string",
        )
        reports.append(f"'{col}': cleaned text (string)")

    return OperationResult(out, "Auto-fix completed: " + "; ".join(reports) + ".")


def _to_camel_case(text: str) -> str:
    """Convert arbitrary text into lower camelCase."""
    words = re.findall(r"[A-Za-z0-9]+", text)
    if not words:
        return ""
    first = words[0].lower()
    rest = [w[:1].upper() + w[1:].lower() for w in words[1:]]
    return first + "".join(rest)


def _to_sentence_case(text: str) -> str:
    """Convert text to Sentence case (first character capitalized, rest lowercased)."""
    collapsed = " ".join(text.split())
    if not collapsed:
        return ""
    return collapsed[:1].upper() + collapsed[1:].lower()


def change_text_case(
    df: pd.DataFrame,
    columns: Iterable[str],
    case_mode: str,
) -> OperationResult:
    """Convert text case in selected columns (upper, lower, title, camel, sentence)."""
    valid_modes = {"upper", "lower", "title", "camel", "sentence"}
    if case_mode not in valid_modes:
        raise ValueError(f"Unsupported case mode '{case_mode}'. Choose from: {', '.join(sorted(valid_modes))}.")

    out = df.copy()
    col_list = list(columns)
    updated_cells = 0
    skipped_cols: list[str] = []

    transforms = {
        "upper": lambda s: " ".join(s.split()).upper(),
        "lower": lambda s: " ".join(s.split()).lower(),
        "title": lambda s: " ".join(s.split()).title(),
        "camel": _to_camel_case,
        "sentence": _to_sentence_case,
    }
    fn = transforms[case_mode]

    for col in col_list:
        series = out[col]
        if (
            pd.api.types.is_numeric_dtype(series)
            or pd.api.types.is_datetime64_any_dtype(series)
            or pd.api.types.is_bool_dtype(series)
        ):
            skipped_cols.append(col)
            continue

        new_vals: list[object] = []
        for val in series.tolist():
            if _is_missing(val):
                new_vals.append(pd.NA)
                continue
            orig_text = str(val)
            converted = fn(orig_text)
            if converted != orig_text:
                updated_cells += 1
            new_vals.append(converted)

        out[col] = pd.Series(new_vals, index=out.index, dtype="string")

    msg = f"Changed case to '{case_mode}' across {len(col_list) - len(skipped_cols)} column(s) ({updated_cells} value(s) modified)."
    if skipped_cols:
        msg += f" Skipped non-text column(s): {', '.join(skipped_cols)}."
    return OperationResult(out, msg)


def round_numbers(
    df: pd.DataFrame,
    columns: Iterable[str],
    *,
    decimals: int = 2,
    fixed_text: bool = False,
    as_integer: bool = False,
) -> OperationResult:
    """Round numeric values in selected columns to N decimals, fixed text, or whole Int64."""
    if decimals < 0 or decimals > 10:
        raise ValueError("Decimal places must be between 0 and 10.")

    out = df.copy()
    col_list = list(columns)
    details: list[str] = []

    for col in col_list:
        series = out[col]
        parsed_nums: list[float | None] = []
        unparsed = 0

        for val in series.tolist():
            if _is_missing(val):
                parsed_nums.append(None)
                continue
            num = _parse_numeric_price(val) if isinstance(val, str) else (
                float(val) if isinstance(val, (int, float)) and not isinstance(val, bool) else None
            )
            if num is None:
                unparsed += 1
            parsed_nums.append(num)

        non_null_count = sum(1 for v in series.tolist() if not _is_missing(v))
        if non_null_count > 0 and unparsed == non_null_count:
            raise ValueError(f"Column '{col}' contains no numeric values to round.")

        if as_integer:
            out_vals = [
                pd.NA if n is None else int(round(n))
                for n in parsed_nums
            ]
            out[col] = pd.Series(out_vals, index=out.index, dtype="Int64")
            mode_desc = "Int64"
        elif fixed_text:
            out_vals = []
            for orig, n in zip(series.tolist(), parsed_nums):
                if _is_missing(orig):
                    out_vals.append(pd.NA)
                elif n is None:
                    out_vals.append(str(orig))
                else:
                    out_vals.append(f"{round(n, decimals):.{decimals}f}")
            out[col] = pd.Series(out_vals, index=out.index, dtype="string")
            mode_desc = f"fixed {decimals}dp text"
        else:
            out_vals = [
                pd.NA if n is None else round(float(n), decimals)
                for n in parsed_nums
            ]
            out[col] = pd.Series(out_vals, index=out.index, dtype="Float64")
            mode_desc = f"Float64 ({decimals}dp)"

        note = f"'{col}' -> {mode_desc}"
        if unparsed:
            note += f" ({unparsed} non-numeric)"
        details.append(note)

    return OperationResult(out, "Rounded values: " + "; ".join(details) + ".")


def handle_missing_values(
    df: pd.DataFrame,
    columns: Iterable[str],
    strategy: str,
    *,
    custom_value: str | None = None,
) -> OperationResult:
    """Handle missing/NaN values via blank, zero, mean, median, mode, custom, or drop_rows."""
    valid = {"blank", "zero", "mean", "median", "mode", "custom", "drop_rows"}
    if strategy not in valid:
        raise ValueError(f"Unknown missing-value strategy '{strategy}'.")

    out = df.copy()
    col_list = list(columns)

    if strategy == "drop_rows":
        before = len(out)
        # Treat whitespace-only strings as missing too when dropping? Keep standard NA + empty string
        mask_keep = ~out[col_list].isna().any(axis=1)
        out = out.loc[mask_keep].reset_index(drop=True)
        removed = before - len(out)
        return OperationResult(
            out,
            f"Dropped {removed} row(s) with missing values in {', '.join(col_list)}.",
        )

    filled_total = 0
    details: list[str] = []

    for col in col_list:
        series = out[col]
        na_mask = series.isna()
        na_count = int(na_mask.sum())
        if na_count == 0:
            details.append(f"'{col}': no missing values")
            continue

        if strategy == "blank":
            out[col] = series.astype("string").fillna("")
            fill_desc = "''"
        elif strategy == "zero":
            if pd.api.types.is_numeric_dtype(series):
                out[col] = series.fillna(0)
            else:
                out[col] = series.astype("object").fillna(0)
            fill_desc = "0"
        elif strategy in ("mean", "median"):
            numeric = pd.to_numeric(series, errors="coerce")
            if numeric.notna().sum() == 0:
                raise ValueError(f"Cannot compute {strategy} for non-numeric column '{col}'.")
            stat_val = float(numeric.mean() if strategy == "mean" else numeric.median())
            if str(series.dtype) == "Int64" and stat_val.is_integer():
                out[col] = series.fillna(int(stat_val))
            else:
                out[col] = numeric.fillna(round(stat_val, 4))
            fill_desc = f"{strategy}={round(stat_val, 4)}"
        elif strategy == "mode":
            modes = series.dropna().mode()
            if modes.empty:
                details.append(f"'{col}': no non-null mode available")
                continue
            mode_val = modes.iloc[0]
            out[col] = series.fillna(mode_val)
            fill_desc = f"mode={mode_val!r}"
        else:  # custom
            replacement = "" if custom_value is None else custom_value
            if pd.api.types.is_numeric_dtype(series):
                num_rep = _try_parse_number(replacement, allow_currency=False)
                if num_rep is not None:
                    if str(series.dtype) == "Int64" and num_rep.is_integer():
                        out[col] = series.fillna(int(num_rep))
                    else:
                        out[col] = series.astype("Float64").fillna(num_rep)
                else:
                    out[col] = series.astype("string").fillna(replacement)
            elif pd.api.types.is_bool_dtype(series):
                low = replacement.strip().lower()
                if low in _BOOL_TRUE | _BOOL_FALSE:
                    out[col] = series.fillna(low in _BOOL_TRUE)
                else:
                    out[col] = series.astype("string").fillna(replacement)
            else:
                out[col] = series.astype("string").fillna(replacement)
            fill_desc = repr(replacement)

        filled_total += na_count
        details.append(f"'{col}': filled {na_count} ({fill_desc})")

    return OperationResult(
        out,
        f"Handled {filled_total} missing value(s): " + "; ".join(details) + ".",
    )


def remove_duplicates(
    df: pd.DataFrame,
    subset: list[str] | None = None,
    *,
    keep: Literal["first", "last"] = "first",
) -> OperationResult:
    """Remove duplicate rows across all or selected columns, keeping first or last."""
    if keep not in ("first", "last"):
        raise ValueError("keep must be 'first' or 'last'.")
    before = len(df)
    out = df.drop_duplicates(subset=subset, keep=keep).reset_index(drop=True)
    removed = before - len(out)
    scope = f"columns ({', '.join(subset)})" if subset else "all columns"
    return OperationResult(
        out,
        f"Removed {removed} duplicate row(s) across {scope} (kept {keep}).",
    )


def find_and_replace(
    df: pd.DataFrame,
    columns: Iterable[str],
    find_text: str,
    replace_text: str,
    *,
    exact_match: bool = False,
    case_sensitive: bool = True,
) -> OperationResult:
    """Find and replace values (exact cell or substring) in selected columns."""
    if find_text == "":
        raise ValueError("Search text cannot be empty.")

    out = df.copy()
    col_list = list(columns)
    replacements = 0
    flags = 0 if case_sensitive else re.IGNORECASE
    pattern = re.compile(re.escape(find_text), flags)

    for col in col_list:
        series = out[col]
        new_vals: list[object] = []
        changed_in_col = False

        for val in series.tolist():
            if _is_missing(val):
                new_vals.append(val)
                continue
            text = str(val)
            if exact_match:
                is_match = (text == find_text) if case_sensitive else (text.lower() == find_text.lower())
                if is_match:
                    new_vals.append(replace_text)
                    replacements += 1
                    changed_in_col = True
                else:
                    new_vals.append(val)
            else:
                new_text, count = pattern.subn(lambda _m: replace_text, text)
                if count > 0:
                    new_vals.append(new_text)
                    replacements += 1
                    changed_in_col = True
                else:
                    new_vals.append(val)

        if changed_in_col:
            out[col] = pd.Series(new_vals, index=out.index, dtype="object" if series.dtype == object else "string")

    mode_str = "exact cell" if exact_match else "substring"
    return OperationResult(
        out,
        f"Find & replace ({mode_str}): updated {replacements} cell(s) in {len(col_list)} column(s).",
    )


def rename_column(df: pd.DataFrame, old_name: str, new_name: str) -> OperationResult:
    """Rename a single column, preventing duplicate names."""
    if old_name not in df.columns:
        raise ValueError(f"Column '{old_name}' not found.")
    target = new_name.strip()
    if not target:
        raise ValueError("New column name cannot be empty.")
    if target != old_name and target in df.columns:
        raise ValueError(f"A column named '{target}' already exists.")

    out = df.rename(columns={old_name: target})
    return OperationResult(out, f"Renamed column '{old_name}' to '{target}'.")


def drop_columns(df: pd.DataFrame, columns: Iterable[str]) -> OperationResult:
    """Drop one or more columns, ensuring at least one column remains."""
    col_list = list(columns)
    if not col_list:
        raise ValueError("No columns selected to drop.")
    remaining = len(df.columns) - len(set(col_list))
    if remaining < 1:
        raise ValueError("Cannot drop all columns; at least one column must remain.")

    out = df.drop(columns=col_list)
    return OperationResult(out, f"Dropped {len(col_list)} column(s): {', '.join(col_list)}.")


def _clean_single_header(name: str, style: str) -> str:
    """Normalize a single column header string according to style."""
    collapsed = " ".join(name.split())
    if style == "trim":
        return collapsed or "column"
    if style == "lower":
        return collapsed.lower() or "column"
    if style == "upper":
        return collapsed.upper() or "COLUMN"
    if style == "title":
        return collapsed.title() or "Column"
    if style == "snake":
        # Convert CamelCase/spaces/punctuation into clean snake_case
        s = re.sub(r"([a-z0-9])([A-Z])", r"\1_\2", collapsed)
        s = re.sub(r"[^A-Za-z0-9]+", "_", s)
        s = re.sub(r"_+", "_", s).strip("_").lower()
        return s or "column"
    raise ValueError(f"Unsupported header style '{style}'.")


def clean_column_headers(df: pd.DataFrame, style: str = "snake") -> OperationResult:
    """Standardize all column headers and automatically disambiguate duplicates."""
    valid_styles = {"trim", "snake", "title", "lower", "upper"}
    if style not in valid_styles:
        raise ValueError(f"Unsupported header style '{style}'.")

    out = df.copy()
    seen: dict[str, int] = {}
    new_headers: list[str] = []
    deduped = 0

    for col in out.columns:
        base = _clean_single_header(str(col), style)
        if base in seen:
            seen[base] += 1
            unique_name = f"{base}_{seen[base]}"
            while unique_name in seen:
                seen[base] += 1
                unique_name = f"{base}_{seen[base]}"
            seen[unique_name] = 1
            new_headers.append(unique_name)
            deduped += 1
        else:
            seen[base] = 1
            new_headers.append(base)

    out.columns = new_headers
    msg = f"Cleaned {len(new_headers)} column header(s) using '{style}' style"
    if deduped:
        msg += f" ({deduped} duplicate header(s) disambiguated)"
    return OperationResult(out, msg + ".")


def _is_cell_blank(value: object) -> bool:
    """Return True if value is missing or a whitespace-only string."""
    if _is_missing(value):
        return True
    if isinstance(value, str) and value.strip() == "":
        return True
    return False


def remove_empty_rows_and_columns(
    df: pd.DataFrame,
    *,
    drop_rows: bool = True,
    drop_cols: bool = True,
) -> OperationResult:
    """Remove completely empty rows and/or columns (including whitespace-only cells)."""
    if not drop_rows and not drop_cols:
        raise ValueError("Select at least one of drop_rows or drop_cols.")

    out = df.copy()
    rows_before, cols_before = out.shape
    blank_mask = out.apply(lambda col: col.map(_is_cell_blank))

    if drop_cols:
        keep_cols = [col for col in out.columns if not bool(blank_mask[col].all())]
        if not keep_cols:
            raise ValueError("All columns are completely empty; cannot remove every column.")
        out = out[keep_cols]
        blank_mask = blank_mask[keep_cols]

    if drop_rows:
        non_empty_row_mask = ~blank_mask.all(axis=1)
        out = out.loc[non_empty_row_mask].reset_index(drop=True)

    removed_rows = rows_before - out.shape[0]
    removed_cols = cols_before - out.shape[1]
    return OperationResult(
        out,
        f"Removed {removed_rows} empty row(s) and {removed_cols} empty column(s).",
    )


def clean_special_characters(
    df: pd.DataFrame,
    columns: Iterable[str],
    mode: str,
    *,
    custom_chars: str = "",
) -> OperationResult:
    """Clean special/control characters or keep digits/letters only in selected columns."""
    valid_modes = {"non_printable", "punctuation", "alphanumeric", "digits_only", "letters_only", "custom_chars"}
    if mode not in valid_modes:
        raise ValueError(f"Unsupported special-character mode '{mode}'.")
    if mode == "custom_chars" and not custom_chars:
        raise ValueError("Please provide characters to strip for 'custom_chars' mode.")

    out = df.copy()
    col_list = list(columns)
    modified = 0
    skipped_cols: list[str] = []
    punct_table = str.maketrans("", "", string.punctuation)

    def _clean_text(text: str) -> str:
        if mode == "non_printable":
            # Replace line breaks/tabs with spaces, strip remaining control chars, collapse spaces
            cleaned = re.sub(r"[\r\n\t]+", " ", text)
            cleaned = re.sub(r"[\x00-\x1f\x7f-\x9f]", "", cleaned)
            return " ".join(cleaned.split())
        if mode == "punctuation":
            return " ".join(text.translate(punct_table).split())
        if mode == "alphanumeric":
            return " ".join(re.sub(r"[^A-Za-z0-9\s]", "", text).split())
        if mode == "digits_only":
            return re.sub(r"[^0-9]", "", text)
        if mode == "letters_only":
            return " ".join(re.sub(r"[^A-Za-z\s]", "", text).split())
        # custom_chars
        trans = str.maketrans("", "", custom_chars)
        return text.translate(trans)

    for col in col_list:
        series = out[col]
        if (
            pd.api.types.is_numeric_dtype(series)
            or pd.api.types.is_datetime64_any_dtype(series)
            or pd.api.types.is_bool_dtype(series)
        ):
            skipped_cols.append(col)
            continue

        new_vals: list[object] = []
        for val in series.tolist():
            if _is_missing(val):
                new_vals.append(pd.NA)
                continue
            orig = str(val)
            cleaned = _clean_text(orig)
            if cleaned != orig:
                modified += 1
            new_vals.append(cleaned)

        out[col] = pd.Series(new_vals, index=out.index, dtype="string")

    msg = f"Cleaned special characters ({mode}) in {len(col_list) - len(skipped_cols)} column(s) ({modified} value(s) modified)."
    if skipped_cols:
        msg += f" Skipped non-text column(s): {', '.join(skipped_cols)}."
    return OperationResult(out, msg)


def filter_rows_by_condition(
    df: pd.DataFrame,
    column: str,
    operator: str,
    value: str,
    *,
    action: str = "remove",
    case_sensitive: bool = False,
) -> OperationResult:
    """Remove or keep rows matching a condition on a single column."""
    if column not in df.columns:
        raise ValueError(f"Column '{column}' not found.")
    if action not in ("remove", "keep"):
        raise ValueError("action must be 'remove' or 'keep'.")

    valid_ops = {"equals", "not_equals", "contains", "not_contains", "gt", "gte", "lt", "lte"}
    if operator not in valid_ops:
        raise ValueError(f"Unsupported operator '{operator}'.")

    series = df[column]
    if operator in ("gt", "gte", "lt", "lte"):
        threshold = _try_parse_number(value, allow_currency=True)
        if threshold is None:
            raise ValueError(f"Comparison value '{value}' must be numeric for operator '{operator}'.")
        numeric_col = pd.Series(
            [_try_parse_number(str(v), allow_currency=True) if not _is_missing(v) else None for v in series.tolist()],
            index=df.index,
            dtype="float64",
        )
        if operator == "gt":
            matched = numeric_col > threshold
        elif operator == "gte":
            matched = numeric_col >= threshold
        elif operator == "lt":
            matched = numeric_col < threshold
        else:
            matched = numeric_col <= threshold
        matched = matched.fillna(False)
    else:
        str_series = series.map(lambda v: "" if _is_missing(v) else str(v))
        target = value if case_sensitive else value.lower()
        comp_series = str_series if case_sensitive else str_series.str.lower()
        non_missing = ~series.isna()

        if operator == "equals":
            matched = non_missing & (comp_series == target)
        elif operator == "not_equals":
            matched = non_missing & (comp_series != target)
        elif operator == "contains":
            matched = non_missing & comp_series.str.contains(re.escape(target), regex=True)
        else:  # not_contains
            matched = non_missing & ~comp_series.str.contains(re.escape(target), regex=True)

    keep_mask = ~matched if action == "remove" else matched
    out = df.loc[keep_mask].reset_index(drop=True)
    matched_count = int(matched.sum())
    verb = "Removed" if action == "remove" else "Kept"
    return OperationResult(
        out,
        f"{verb} {matched_count} row(s) where '{column}' {operator} {value!r} ({len(out)} row(s) remaining).",
    )


def quick_clean_all(df: pd.DataFrame, *, auto_fix: bool = False) -> OperationResult:
    """Run fast 1-click pipeline: empty rows/cols -> clean headers -> trim -> duplicates -> optional auto-fix."""
    steps_summary: list[str] = []
    cur = df.copy()

    res_empty = remove_empty_rows_and_columns(cur, drop_rows=True, drop_cols=True)
    empty_rows_del = int(cur.shape[0] - res_empty.dataframe.shape[0])
    empty_cols_del = int(cur.shape[1] - res_empty.dataframe.shape[1])
    cur = res_empty.dataframe
    steps_summary.append(res_empty.summary)

    res_headers = clean_column_headers(cur, style="snake")
    cur = res_headers.dataframe
    steps_summary.append(res_headers.summary)

    res_trim = trim_whitespace(cur, list(cur.columns))
    cur = res_trim.dataframe
    steps_summary.append(res_trim.summary)

    res_dupes = remove_duplicates(cur, subset=None, keep="first")
    dupes_del = int(cur.shape[0] - res_dupes.dataframe.shape[0])
    cur = res_dupes.dataframe
    steps_summary.append(res_dupes.summary)

    if auto_fix:
        res_fix = auto_fix_columns(cur, list(cur.columns))
        cur = res_fix.dataframe
        steps_summary.append(res_fix.summary)

    headline = (
        f"Quick Clean All finished: {df.shape[0]:,} \u2192 {cur.shape[0]:,} rows "
        f"(removed {empty_rows_del} empty row(s), {empty_cols_del} empty column(s), {dupes_del} duplicate row(s))"
    )
    return OperationResult(cur, headline + " | " + " | ".join(steps_summary))
