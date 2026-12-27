"""Deterministic, formula-driven chart & KPI generator with Date filter, Slicers, and Custom Charts (zero AI)."""

from __future__ import annotations

import re
from dataclasses import dataclass, field

import numpy as np
import pandas as pd

from app.models.schemas import (
    AggFunc,
    ChartConfigOverride,
    ChartConfigSpec,
    ChartSeries,
    ColumnOption,
    CustomChartSpec,
    CustomKpiSpec,
    DateFilterSpec,
    DateRangeOption,
    Granularity,
    KpiAggFunc,
    KpiCardItem,
    SlicerColumnOption,
    VisualChart,
    VisualDashboardResponse,
)
from data_cleaner.cleaner import (
    _BOOL_FALSE,
    _BOOL_TRUE,
    _CODE_NAME_HINTS,
    _CURRENCY_NAME_HINTS,
    _DATE_NAME_HINTS,
    _EMAIL_NAME_HINTS,
    _EMAIL_RE,
    _is_missing,
    _parse_datetime_series,
    _parse_numeric_price,
)


_ID_NAME_HINTS = ("_id", "id_", "uuid", "guid", "ssn", "iban", "account")
_CURRENCY_PATTERNS: tuple[tuple[str, re.Pattern[str], str], ...] = (
    ("USD", re.compile(r"\$|\bUSD\b", re.IGNORECASE), "$"),
    ("EUR", re.compile(r"\u20ac|\bEUR\b", re.IGNORECASE), "EUR "),
    ("GBP", re.compile(r"\u00a3|\bGBP\b", re.IGNORECASE), "\u00a3"),
    ("INR", re.compile(r"\u20b9|\bINR\b|\bRs\.?\b", re.IGNORECASE), "\u20b9"),
    ("JPY", re.compile(r"\u00a5|\bJPY\b", re.IGNORECASE), "\u00a5"),
)
_MEASURE_PRIORITY_HINTS = (
    "revenue",
    "sales",
    "total",
    "amount",
    "price",
    "profit",
    "cost",
    "salary",
    "budget",
    "fee",
    "qty",
    "quantity",
    "units",
    "score",
    "discount",
    "age",
    "rating",
)

_SLICER_PRIORITY_HINTS = (
    "product",
    "item",
    "city",
    "country",
    "state",
    "region",
    "pin",
    "pincode",
    "pin_code",
    "zip",
    "postal",
    "category",
    "sub_category",
    "department",
    "dept",
    "status",
    "segment",
    "brand",
    "channel",
    "payment",
    "gender",
    "verified",
    "active",
)

_KNOWN_SEMANTIC_HINTS = (
    set(_MEASURE_PRIORITY_HINTS)
    | set(_SLICER_PRIORITY_HINTS)
    | set(_DATE_NAME_HINTS)
    | set(_EMAIL_NAME_HINTS)
    | set(_CODE_NAME_HINTS)
    | {
        "name",
        "first",
        "last",
        "full",
        "customer",
        "client",
        "user",
        "order",
        "address",
        "street",
        "company",
        "title",
        "role",
        "type",
        "mode",
        "tax",
        "margin",
        "count",
        "number",
        "month",
        "year",
        "week",
        "day",
        "ship",
        "delivery",
        "warehouse",
        "store",
        "branch",
        "vendor",
        "supplier",
    }
)

_CRYPTIC_HEADER_RE = re.compile(
    r"^(?:[a-z]{1,2}\d*|(?:col|column|field|fld|var|attr|val|data|item|x|y|z|f|c|v)_?\d+|unnamed:\s*\d+)$",
    re.IGNORECASE,
)

_AGG_LABELS: dict[AggFunc, str] = {
    "sum": "Total",
    "mean": "Average",
    "count": "Count of",
    "min": "Min",
    "max": "Max",
    "median": "Median",
}

_KPI_AGG_LABELS: dict[KpiAggFunc, str] = {
    "sum": "Total",
    "mean": "Average",
    "count": "Count",
    "nunique": "Distinct",
    "min": "Min",
    "max": "Max",
    "median": "Median",
}


@dataclass
class _ProfiledColumns:
    measures: list[tuple[str, pd.Series, str]]
    dates: list[tuple[str, pd.Series]]
    booleans: list[tuple[str, pd.Series]]
    categories: list[tuple[str, pd.Series, int]]
    emails: list[str]
    measure_map: dict[str, tuple[pd.Series, str]]
    date_map: dict[str, pd.Series]
    # Text columns with too many values for a pie/slicer (61+), still good for a "Top 10" ranking.
    rankables: list[tuple[str, pd.Series, int]]
    # Name of a measure the app calculated itself (e.g. "Revenue"), and how, if any.
    derived_measure: str | None = None
    derived_formula: str | None = None
    mixed_currency_cols: dict[str, list[str]] = field(default_factory=dict)


_DETECTION_SAMPLE_SIZE = 3000


def _detection_sample(non_null: pd.Series) -> pd.Series:
    """Evenly spaced sample used to guess a column's type quickly on large datasets."""
    if len(non_null) <= _DETECTION_SAMPLE_SIZE:
        return non_null
    positions = np.linspace(0, len(non_null) - 1, _DETECTION_SAMPLE_SIZE).astype(int)
    return non_null.iloc[positions]


def _map_unique(series: pd.Series, fn) -> pd.Series:
    """Apply fn once per distinct non-missing value and map the results back onto every row.

    Spreadsheet columns repeat values heavily, so this is far faster than a per-row Python loop.
    Missing cells stay missing (NaN).
    """
    non_null = series.dropna()
    if non_null.empty:
        return pd.Series(np.nan, index=series.index, dtype=object)
    mapping = {v: fn(v) for v in pd.unique(non_null)}
    return series.map(mapping)


def _parse_numeric_fast(series: pd.Series) -> pd.Series:
    """Parse numbers/currency text (e.g. '$1,250.50', '(120)') into float64."""
    if pd.api.types.is_numeric_dtype(series) and not pd.api.types.is_bool_dtype(series):
        return pd.to_numeric(series, errors="coerce").astype("float64")
    return pd.to_numeric(_map_unique(series, _parse_numeric_price), errors="coerce").astype("float64")


def _parse_datetime_fast(series: pd.Series) -> pd.Series:
    """Parse mixed date strings into datetimes, parsing each distinct value only once."""
    if pd.api.types.is_datetime64_any_dtype(series):
        return series
    non_null = series.dropna()
    if non_null.empty:
        return pd.Series(pd.NaT, index=series.index, dtype="datetime64[ns]")
    uniques = pd.Series(pd.unique(non_null), dtype=object)
    parsed = _parse_datetime_series(uniques)
    mapping = dict(zip(uniques.tolist(), parsed.tolist()))
    try:
        return pd.to_datetime(series.map(mapping), errors="coerce")
    except (TypeError, ValueError):
        return _parse_datetime_series(series)


_SPACE_AROUND_PUNCT_RE = re.compile(r"\s*([,;/|])\s*")
_WORD_COMMA_RE = re.compile(r"(?<=[^\d\s,])\s*,\s*(?=[^\d\s])")


def _clean_text_fast(series: pd.Series) -> pd.Series:
    """Collapse whitespace; blank cells become missing.

    Spellings that differ only in letter case or spaces around commas ("Bristol, Uk",
    "bristol , uk") are grouped together and shown with the spelling used most often,
    so charts and slicers do not split one city or product into several bars.
    """

    def _clean(value: object) -> object:
        text = " ".join(str(value).split())
        # "Glasgow ,Uk" -> "Glasgow, Uk" (commas between words only; "1,250" stays as it is)
        text = _WORD_COMMA_RE.sub(", ", text)
        return text if text else pd.NA

    out = _map_unique(series, _clean).astype(object)
    out = out.where(out.notna(), pd.NA)

    counts = out.dropna().value_counts()  # most frequent first
    if len(counts) < 2:
        return out
    keys = [_SPACE_AROUND_PUNCT_RE.sub(r"\1", str(v).casefold()) for v in counts.index]
    if len(set(keys)) == len(keys):
        return out
    canonical: dict[str, object] = {}
    best_score: dict[str, tuple[bool, int]] = {}
    for variant, key, cnt in zip(counts.index, keys, counts.to_numpy()):
        text = str(variant)
        score = (text != text.lower() and text != text.upper(), int(cnt))
        if key not in best_score or score > best_score[key]:
            best_score[key] = score
            canonical[key] = variant
    mapping = {variant: canonical[key] for variant, key in zip(counts.index, keys)}
    mapped = out.map(mapping)
    return mapped.where(mapped.notna(), pd.NA).astype(object)


_PERSON_NAME_PART_TOKENS = {"first", "last", "middle", "surname", "given", "fname", "lname", "firstname", "lastname"}


def _is_person_name_part(col_name: str) -> bool:
    """'First Name' / 'Last Name' are not useful for a business ranking chart ('Customer Name' is)."""
    tokens = {t.lower() for t in re.split(r"[^A-Za-z0-9]+", col_name) if t}
    return bool(tokens & _PERSON_NAME_PART_TOKENS)


# Words that mark a business dimension worth ranking (Top 10 products, cities, customers...).
_RANKING_PRIORITY_HINTS = (
    "product",
    "item",
    "sku",
    "customer",
    "client",
    "category",
    "brand",
    "city",
    "country",
    "region",
    "state",
    "store",
    "branch",
    "department",
    "dept",
    "vendor",
    "supplier",
    "channel",
    "segment",
    "salesperson",
    "employee",
    "company",
)

_AVERAGE_HINTS = ("age", "discount", "rate", "score", "rating", "percent", "pct", "%")


def _prefers_average(col_name: str) -> bool:
    """Columns such as Discount, Rating or Age are averaged, not added up."""
    low = col_name.lower()
    return any(k in low for k in _AVERAGE_HINTS)


def _is_header_understood(col_name: str) -> bool:
    """Return True if header looks like a meaningful domain/English column name."""
    cleaned = col_name.strip()
    if not cleaned or _CRYPTIC_HEADER_RE.match(cleaned):
        return False
    tokens = [t.lower() for t in re.split(r"[^A-Za-z0-9]+", cleaned) if t]
    if not tokens:
        return False
    for tok in tokens:
        if any(hint in tok for hint in _KNOWN_SEMANTIC_HINTS):
            return True
    # Readable word(s) >= 3 letters without trailing random numbers
    alpha_tokens = [t for t in tokens if t.isalpha() and len(t) >= 3]
    return len(alpha_tokens) >= 1 and not any(re.match(r"^[a-z]{1,2}\d+$", t) for t in tokens)


def _is_identifier_column(col_name: str, unique_ratio: float, total_rows: int) -> bool:
    low = col_name.lower().strip()
    if low == "id" or any(h in low for h in _ID_NAME_HINTS) or any(h in low for h in _CODE_NAME_HINTS):
        return True
    if total_rows >= 20 and unique_ratio > 0.9:
        return True
    return False


def _detect_currency_prefix(col_name: str, raw_vals: list[object]) -> tuple[str, list[str]]:
    str_sample = [v for v in raw_vals if isinstance(v, str) and v.strip()]
    found_codes: list[str] = []
    prefix_by_code: dict[str, str] = {}
    if str_sample:
        joined_sample = pd.Series(str_sample, dtype="string")
        for code, pattern, prefix in _CURRENCY_PATTERNS:
            if bool(joined_sample.str.contains(pattern, regex=True).any()):
                found_codes.append(code)
                prefix_by_code[code] = prefix

    if len(found_codes) > 1:
        # Format mixed-currency totals as plain numbers so no misleading currency symbol is guessed.
        return "", found_codes
    if len(found_codes) == 1:
        return prefix_by_code[found_codes[0]], found_codes

    low = col_name.lower()
    if any(h in low for h in _CURRENCY_NAME_HINTS):
        return "$", ["USD"]
    return "", []


def _profile_dataframe(df: pd.DataFrame) -> _ProfiledColumns:
    measures: list[tuple[str, pd.Series, str]] = []
    dates: list[tuple[str, pd.Series]] = []
    booleans: list[tuple[str, pd.Series]] = []
    categories: list[tuple[str, pd.Series, int]] = []
    rankables: list[tuple[str, pd.Series, int]] = []
    emails: list[str] = []
    mixed_currency_cols: dict[str, list[str]] = {}

    total_rows = len(df)

    for col in df.columns:
        col_str = str(col)
        series = df[col]
        non_null_all = series.dropna()
        if non_null_all.empty:
            continue
        # Guess the column type from an evenly spaced sample; parse full columns only once decided.
        sample = _detection_sample(non_null_all)
        non_null = sample.tolist()

        col_lower = col_str.lower()
        str_vals = [" ".join(str(v).split()) for v in non_null if str(v).strip() != ""]
        if not str_vals:
            continue

        email_hits = sum(1 for s in str_vals if _EMAIL_RE.match(s))
        if any(h in col_lower for h in _EMAIL_NAME_HINTS) or (email_hits / len(str_vals) >= 0.7):
            emails.append(col_str)
            continue

        if pd.api.types.is_bool_dtype(series):
            clean_bool = series.map(lambda v: pd.NA if _is_missing(v) else ("Yes" if bool(v) else "No"))
            booleans.append((col_str, clean_bool))
            continue

        lowered = [s.lower() for s in str_vals]
        has_alpha_bool = any(s in {"true", "false", "yes", "no", "y", "n", "t", "f"} for s in lowered)
        bool_words = _BOOL_TRUE | _BOOL_FALSE
        if all(s in bool_words for s in lowered) and (
            has_alpha_bool or any(h in col_lower for h in ("is_", "has_", "active", "verified", "flag"))
        ):
            all_words = {" ".join(str(v).split()).lower() for v in pd.unique(non_null_all)} - {""}
            if all_words <= bool_words:
                clean_bool = _map_unique(
                    series,
                    lambda v: pd.NA
                    if not str(v).strip()
                    else ("Yes" if " ".join(str(v).split()).lower() in _BOOL_TRUE else "No"),
                ).astype(object)
                booleans.append((col_str, clean_bool.where(clean_bool.notna(), pd.NA)))
                continue

        if pd.api.types.is_datetime64_any_dtype(series):
            dates.append((col_str, series))
            continue

        if any(h in col_lower for h in _DATE_NAME_HINTS) or not pd.api.types.is_numeric_dtype(series):
            looks_plain_number = all(re.match(r"^-?\d+(?:\.\d+)?$", s.replace(",", "")) for s in str_vals[:30])
            if not looks_plain_number or any(h in col_lower for h in _DATE_NAME_HINTS):
                parsed_sample = _parse_datetime_series(sample)
                if int(parsed_sample.notna().sum()) / len(non_null) >= 0.75:
                    dates.append((col_str, _parse_datetime_fast(series)))
                    continue

        unique_ratio = int(non_null_all.nunique()) / len(non_null_all)
        is_id_col = _is_identifier_column(col_str, unique_ratio, total_rows)
        if is_id_col and not any(h in col_lower for h in _CURRENCY_NAME_HINTS):
            continue

        if pd.api.types.is_numeric_dtype(series):
            num_series = pd.to_numeric(series, errors="coerce").astype("float64")
            prefix, currencies_found = _detect_currency_prefix(col_str, non_null)
            if len(currencies_found) > 1:
                mixed_currency_cols[col_str] = currencies_found
            measures.append((col_str, num_series, prefix))
            continue

        parsed_ok = sum(1 for v in non_null if pd.notna(_parse_numeric_price(v)))
        if parsed_ok / len(non_null) >= 0.8:
            prefix, currencies_found = _detect_currency_prefix(col_str, non_null)
            if len(currencies_found) > 1:
                mixed_currency_cols[col_str] = currencies_found
            measures.append((col_str, _parse_numeric_fast(series), prefix))
            continue

        clean_cat = _clean_text_fast(series)
        non_null_cat = clean_cat.dropna()
        nunique = int(non_null_cat.nunique())
        if 2 <= nunique <= 60:
            categories.append((col_str, clean_cat, nunique))
        elif (
            60 < nunique <= 5000
            and nunique / max(len(non_null_cat), 1) <= 0.6
            and not _is_person_name_part(col_str)
        ):
            rankables.append((col_str, clean_cat, nunique))

    def _measure_rank(item: tuple[str, pd.Series, str]) -> tuple[int, str]:
        low = item[0].lower()
        for idx, hint in enumerate(_MEASURE_PRIORITY_HINTS):
            if hint in low:
                return (idx, low)
        return (len(_MEASURE_PRIORITY_HINTS), low)

    measures.sort(key=_measure_rank)
    categories.sort(key=lambda item: (abs(item[2] - 6), item[2], item[0].lower()))
    rankables.sort(key=lambda item: (not _has_ranking_hint(item[0]), item[2], item[0].lower()))

    derived_name = derived_formula = None
    derived = _derive_revenue_measure(measures)
    if derived is not None:
        measures.insert(0, derived[:3])
        derived_name, derived_formula = derived[0], derived[3]

    return _ProfiledColumns(
        measures=measures,
        dates=dates,
        booleans=booleans,
        categories=categories,
        emails=emails,
        measure_map={name: (s, pref) for name, s, pref in measures},
        date_map={name: s for name, s in dates},
        rankables=rankables,
        derived_measure=derived_name,
        derived_formula=derived_formula,
        mixed_currency_cols=mixed_currency_cols,
    )


def _has_ranking_hint(col_name: str) -> bool:
    low = col_name.lower()
    return any(h in low for h in _RANKING_PRIORITY_HINTS)


def _derive_revenue_measure(
    measures: list[tuple[str, pd.Series, str]],
) -> tuple[str, pd.Series, str, str] | None:
    """Unit Price x Quantity gives the order value. Adding up unit prices alone means little.

    Only used when the file has a price column and a quantity column but no ready-made
    revenue / sales / amount / total column.
    """
    names_low = [m[0].lower() for m in measures]
    if any(any(h in n for h in ("revenue", "sales", "amount", "total", "value")) for n in names_low):
        return None
    price = next((m for m in measures if "price" in m[0].lower()), None)
    qty = next((m for m in measures if any(h in m[0].lower() for h in ("qty", "quantity", "units"))), None)
    if price is None or qty is None:
        return None
    value = price[1] * qty[1]
    if int(value.notna().sum()) == 0:
        return None
    return ("Revenue", value, price[2], f"{price[0]} × {qty[0]}")


def _subset_profile(prof: _ProfiledColumns, index: pd.Index) -> _ProfiledColumns:
    """Re-use the column types found on the full file for a filtered set of rows.

    Keeps chart types stable while slicing and avoids re-detecting every column.
    """

    def _sub(series: pd.Series) -> pd.Series:
        return series.loc[index]

    measures = [(n, _sub(s), pref) for n, s, pref in prof.measures]
    dates = [(n, _sub(s)) for n, s in prof.dates]
    categories = [(n, _sub(s), int(_sub(s).dropna().nunique())) for n, s, _ in prof.categories]
    rankables = [(n, _sub(s), int(_sub(s).dropna().nunique())) for n, s, _ in prof.rankables]
    return _ProfiledColumns(
        measures=measures,
        dates=dates,
        booleans=[(n, _sub(s)) for n, s in prof.booleans],
        categories=categories,
        emails=list(prof.emails),
        measure_map={name: (s, pref) for name, s, pref in measures},
        date_map={name: s for name, s in dates},
        rankables=rankables,
        derived_measure=prof.derived_measure,
        derived_formula=prof.derived_formula,
        mixed_currency_cols={k: list(v) for k, v in prof.mixed_currency_cols.items()},
    )


def _fmt_num(val: float, prefix: str = "", suffix: str = "") -> str:
    sign = "-" if val < 0 else ""
    val = abs(val)
    if val >= 1_000_000:
        return f"{sign}{prefix}{val / 1_000_000:,.2f}M{suffix}"
    if float(val).is_integer():
        return f"{sign}{prefix}{int(val):,}{suffix}"
    return f"{sign}{prefix}{val:,.2f}{suffix}"


def _build_all_column_options(df: pd.DataFrame, prof: _ProfiledColumns) -> list[ColumnOption]:
    measure_set = {m[0] for m in prof.measures}
    date_set = {d[0] for d in prof.dates}
    cat_set = {c[0] for c in prof.categories}
    bool_set = {b[0] for b in prof.booleans}

    options: list[ColumnOption] = []
    for col in df.columns:
        name = str(col)
        if name in measure_set:
            role = "measure"
        elif name in date_set:
            role = "date"
        elif name in bool_set:
            role = "boolean"
        elif name in cat_set:
            role = "category"
        else:
            role = "text"
        options.append(ColumnOption(name=name, role=role))
    if prof.derived_measure:
        options.append(ColumnOption(name=prof.derived_measure, role="measure"))
    return options


def _build_slicer_options(df: pd.DataFrame, prof: _ProfiledColumns) -> list[SlicerColumnOption]:
    """Identify columns suitable for dashboard Slicers (Product, City, Country, Pincode, etc.)."""
    date_set = {d[0] for d in prof.dates}
    measure_set = {m[0] for m in prof.measures}
    bool_set = {b[0] for b in prof.booleans}
    cat_set = {c[0] for c in prof.categories}

    bool_series = {name: s for name, s in prof.booleans}
    cat_series = {name: s for name, s, _ in prof.categories}

    slicers: list[SlicerColumnOption] = []
    for col in df.columns:
        col_str = str(col)
        if col_str in date_set or col_str in prof.emails:
            continue
        # Boolean columns ('1', 'yes', 'TRUE', 'False'...) are offered as clean Yes/No values,
        # text columns with case variants grouped ("Bristol, Uk" = "bristol, uk").
        if col_str in bool_series:
            series = bool_series[col_str]
        elif col_str in cat_series:
            series = cat_series[col_str]
        elif col_str in measure_set:
            series = df[col]
        else:
            if int(df[col].nunique(dropna=True)) > 500:
                continue
            series = _slicer_match_series(df, col_str)
        counts = series.value_counts(dropna=False)
        unique_cnt = int(len(counts))
        if unique_cnt < 2 or unique_cnt > 250:
            continue

        low = col_str.lower()
        is_priority = any(h in low for h in _SLICER_PRIORITY_HINTS)
        # Skip high-cardinality raw float measures unless it's a priority slicer like pincode/zip
        if col_str in measure_set and not is_priority and unique_cnt > 25:
            continue

        role = (
            "boolean"
            if col_str in bool_set
            else ("category" if col_str in cat_set else ("measure" if col_str in measure_set else "text"))
        )

        vals: list[str] = []
        has_missing = False
        for raw_v in counts.index.tolist():
            if _is_missing(raw_v) or str(raw_v).strip() == "":
                has_missing = True
                continue
            vals.append(" ".join(str(raw_v).split()))
            if len(vals) >= 100:
                break
        if has_missing:
            vals.insert(0, "__MISSING__")

        slicers.append(
            SlicerColumnOption(
                column=col_str,
                role=role,
                unique_count=unique_cnt,
                values=vals,
                priority=is_priority,
            )
        )

    slicers.sort(key=lambda s: (not s.priority, s.unique_count, s.column.lower()))
    return slicers


def _slicer_match_series(df: pd.DataFrame, col_name: str) -> pd.Series:
    """Values used both for a text slicer's options and for filtering by it."""
    return _clean_text_fast(df[col_name])


def _resolve_dimension_series(df: pd.DataFrame, prof: _ProfiledColumns, col_name: str) -> pd.Series:
    if col_name not in df.columns:
        raise ValueError(f"Column '{col_name}' does not exist in dataset.")
    for name, s in prof.booleans:
        if name == col_name:
            return s
    for name, s, _ in prof.categories:
        if name == col_name:
            return s
    for name, s, _ in prof.rankables:
        if name == col_name:
            return s
    if col_name in prof.date_map:
        return prof.date_map[col_name].dt.strftime("%Y-%m-%d")
    return _clean_text_fast(df[col_name])


def _resolve_measure_series(
    df: pd.DataFrame,
    prof: _ProfiledColumns,
    y_col: str | None,
) -> tuple[str, pd.Series | None, str]:
    if not y_col or y_col == "__count__":
        return "Record Count", None, ""
    if y_col in prof.measure_map:
        s, pref = prof.measure_map[y_col]
        return y_col, s, pref
    if y_col not in df.columns:
        raise ValueError(f"Column '{y_col}' does not exist in dataset.")
    raw = df[y_col]
    parsed = _parse_numeric_fast(raw)
    if parsed.notna().sum() == 0:
        raise ValueError(f"Column '{y_col}' contains no numeric values for aggregation.")
    pref = _detect_currency_prefix(y_col, raw.dropna().head(100).tolist())
    return y_col, parsed, pref


def _aggregate_grouped(grouped_obj: pd.core.groupby.SeriesGroupBy, agg: AggFunc) -> pd.Series:
    if agg == "sum":
        return grouped_obj.sum()
    if agg == "mean":
        return grouped_obj.mean()
    if agg == "count":
        return grouped_obj.count()
    if agg == "min":
        return grouped_obj.min()
    if agg == "max":
        return grouped_obj.max()
    if agg == "median":
        return grouped_obj.median()
    return grouped_obj.sum()


def _aggregate_scalar(series: pd.Series, agg: AggFunc) -> float:
    valid = series.dropna()
    if valid.empty:
        return 0.0
    if agg == "sum":
        return float(valid.sum())
    if agg == "mean":
        return float(valid.mean())
    if agg == "count":
        return float(valid.count())
    if agg == "min":
        return float(valid.min())
    if agg == "max":
        return float(valid.max())
    if agg == "median":
        return float(valid.median())
    return float(valid.sum())


def _apply_filters(
    df: pd.DataFrame,
    date_filter: DateFilterSpec | None,
    slicers: dict[str, list[str]] | None,
    match_columns: dict[str, pd.Series] | None = None,
    raw_columns: set[str] | None = None,
) -> tuple[pd.DataFrame, DateFilterSpec | None, dict[str, list[str]]]:
    """Filter rows by date range and slicers.

    match_columns: per column, the cleaned full-file values that the slicer options were built
    from (Yes/No booleans, grouped text). raw_columns: number columns matched on their raw value.
    """
    work = df
    active_date: DateFilterSpec | None = None
    active_slicers: dict[str, list[str]] = {}

    if date_filter is not None:
        col = date_filter.column
        if col not in work.columns:
            raise ValueError(f"Date filter column '{col}' does not exist.")
        parsed = _parse_datetime_fast(work[col])
        mask = pd.Series(True, index=work.index)
        if date_filter.start_date:
            start_ts = pd.to_datetime(date_filter.start_date, errors="coerce")
            if pd.isna(start_ts):
                raise ValueError(f"Invalid start date '{date_filter.start_date}'.")
            mask = mask & (parsed >= start_ts)
        if date_filter.end_date:
            end_ts = pd.to_datetime(date_filter.end_date, errors="coerce")
            if pd.isna(end_ts):
                raise ValueError(f"Invalid end date '{date_filter.end_date}'.")
            end_inclusive = end_ts + pd.Timedelta(days=1) - pd.Timedelta(microseconds=1)
            mask = mask & (parsed <= end_inclusive)
        if date_filter.start_date or date_filter.end_date:
            mask = mask & parsed.notna()
        work = work.loc[mask]
        active_date = date_filter

    if slicers:
        for col_name, selected_vals in slicers.items():
            if not selected_vals or col_name not in work.columns:
                continue
            cleaned_vals = [str(v) for v in selected_vals]
            active_slicers[col_name] = cleaned_vals
            include_missing = "__MISSING__" in cleaned_vals
            selected_set = {v for v in cleaned_vals if v != "__MISSING__"}

            def _match(val: object) -> bool:
                if _is_missing(val) or str(val).strip() == "":
                    return include_missing
                return " ".join(str(val).split()) in selected_set

            source = (match_columns or {}).get(col_name)
            if source is None and col_name not in (raw_columns or set()):
                source = _slicer_match_series(df, col_name)
            values = source.loc[work.index] if source is not None else work[col_name]
            keep = _map_unique(values, _match).fillna(include_missing).astype(bool)
            work = work.loc[keep]

    return work.copy(), active_date, active_slicers


def _build_custom_kpi_item(
    df: pd.DataFrame,
    prof: _ProfiledColumns,
    spec: CustomKpiSpec,
) -> KpiCardItem | None:
    if spec.column not in df.columns:
        return None
    agg = spec.agg
    agg_label = _KPI_AGG_LABELS[agg]
    title = spec.title.strip() if spec.title and spec.title.strip() else f"{agg_label} {spec.column}"
    total_rows = int(df.shape[0])

    if total_rows == 0:
        return KpiCardItem(
            id=spec.id,
            title=title,
            value="0" if agg in ("count", "nunique") else "—",
            subtitle="0 matching rows under active filters",
            badge=agg_label,
            is_custom=True,
        )

    raw_vals = df[spec.column].tolist()
    non_missing = [v for v in raw_vals if not _is_missing(v) and str(v).strip() != ""]

    if agg == "count":
        return KpiCardItem(
            id=spec.id,
            title=title,
            value=f"{len(non_missing):,}",
            subtitle=f"{len(non_missing):,} non-missing of {total_rows:,} rows",
            badge="Count",
            is_custom=True,
        )

    if agg == "nunique":
        uniq_cnt = len({" ".join(str(v).split()) for v in non_missing})
        return KpiCardItem(
            id=spec.id,
            title=title,
            value=f"{uniq_cnt:,}",
            subtitle=f"{uniq_cnt:,} unique values across {len(non_missing):,} rows",
            badge="Distinct",
            is_custom=True,
        )

    if spec.column in prof.date_map and agg in ("min", "max"):
        dt_valid = prof.date_map[spec.column].dropna()
        if not dt_valid.empty:
            chosen_dt = dt_valid.min() if agg == "min" else dt_valid.max()
            return KpiCardItem(
                id=spec.id,
                title=title,
                value=chosen_dt.strftime("%Y-%m-%d"),
                subtitle=f"Range: {dt_valid.min().strftime('%Y-%m-%d')} to {dt_valid.max().strftime('%Y-%m-%d')}",
                badge=agg_label,
                is_custom=True,
            )

    if spec.column in prof.measure_map:
        num_series, pref = prof.measure_map[spec.column]
    else:
        num_series = _parse_numeric_fast(df[spec.column])
        pref = _detect_currency_prefix(spec.column, non_missing[:100])

    valid_num = num_series.dropna()
    if not valid_num.empty:
        scalar = _aggregate_scalar(num_series, agg)  # type: ignore[arg-type]
        return KpiCardItem(
            id=spec.id,
            title=title,
            value=_fmt_num(scalar, prefix=pref),
            subtitle=(
                f"Min {_fmt_num(float(valid_num.min()), pref)} • "
                f"Avg {_fmt_num(float(valid_num.mean()), pref)} • "
                f"Max {_fmt_num(float(valid_num.max()), pref)}"
            ),
            badge=agg_label,
            is_custom=True,
        )

    if agg in ("min", "max") and non_missing:
        cleaned_strs = sorted(" ".join(str(v).split()) for v in non_missing)
        return KpiCardItem(
            id=spec.id,
            title=title,
            value=cleaned_strs[0] if agg == "min" else cleaned_strs[-1],
            subtitle=f"Alphabetical {agg} across {len(cleaned_strs):,} values",
            badge=agg_label,
            is_custom=True,
        )

    return KpiCardItem(
        id=spec.id,
        title=title,
        value="N/A",
        subtitle=f"'{spec.column}' is text — try Count or Distinct Count",
        badge=agg_label,
        is_custom=True,
    )


def _build_kpi_chart(
    df: pd.DataFrame,
    prof: _ProfiledColumns,
    override: ChartConfigOverride | None = None,
    custom_kpis: list[CustomKpiSpec] | None = None,
) -> VisualChart:
    total_rows = int(df.shape[0])
    total_cols = int(df.shape[1])
    total_cells = max(total_rows * total_cols, 1)
    missing_cells = int(df.isna().sum().sum()) if total_rows > 0 else 0
    completeness = round(((total_cells - missing_cells) / total_cells) * 100.0, 1) if total_rows > 0 else 0.0

    focus_col = override.y_col if override and override.y_col else (prof.measures[0][0] if prof.measures else "__count__")
    focus_agg: AggFunc = override.agg if override and override.agg else "sum"

    kpis: list[KpiCardItem] = [
        KpiCardItem(
            id="kpi_rows",
            title="Total Records",
            value=f"{total_rows:,}",
            subtitle=f"{total_cols} columns • {completeness}% data completeness",
            badge="Dataset",
        ),
    ]

    ordered_measures = list(prof.measures)
    if override and override.y_col and override.y_col != "__count__":
        col_label, s, pref = _resolve_measure_series(df, prof, override.y_col)
        if s is not None:
            ordered_measures = [(col_label, s, pref)] + [m for m in ordered_measures if m[0] != col_label]

    for idx, (col_name, num_series, prefix) in enumerate(ordered_measures[:4]):
        valid = num_series.dropna()
        if valid.empty:
            continue
        col_avg = float(valid.mean())
        col_max = float(valid.max())
        col_min = float(valid.min())

        if idx == 0 and override and override.agg:
            chosen_agg = override.agg
        else:
            use_avg = _prefers_average(col_name) or (
                prof.derived_measure is not None and "price" in col_name.lower() and col_name != prof.derived_measure
            )
            chosen_agg = "mean" if use_avg else focus_agg

        primary_num = _aggregate_scalar(num_series, chosen_agg)
        primary_pref = "" if chosen_agg == "count" else prefix
        primary_val = _fmt_num(primary_num, prefix=primary_pref)
        currencies_found = prof.mixed_currency_cols.get(col_name, [])
        is_mixed_currency = len(currencies_found) > 1
        kpis.append(
            KpiCardItem(
                id=f"kpi_measure_{idx}",
                title=f"{_AGG_LABELS[chosen_agg]} {col_name}",
                value=primary_val,
                subtitle=(
                    (f"= {prof.derived_formula} per row • " if col_name == prof.derived_measure else "")
                    + f"Min {_fmt_num(col_min, prefix)} • Avg {_fmt_num(col_avg, prefix)} • Max {_fmt_num(col_max, prefix)}"
                ),
                badge=_AGG_LABELS[chosen_agg],
                is_mixed_currency=is_mixed_currency,
                currencies_found=currencies_found,
            )
        )

    if len(kpis) < 4 and prof.categories:
        cat_name, cat_series, nunique = prof.categories[0]
        if not cat_series.dropna().empty:
            top_val = str(cat_series.dropna().mode().iloc[0])
            kpis.append(
                KpiCardItem(
                    id="kpi_top_cat",
                    title=f"Top {cat_name}",
                    value=top_val,
                    subtitle=f"{nunique} unique values",
                    badge="Top Segment",
                )
            )

    auto_kpis = kpis[:5]
    custom_kpi_items: list[KpiCardItem] = []
    for kspec in custom_kpis or []:
        built_item = _build_custom_kpi_item(df, prof, kspec)
        if built_item is not None:
            custom_kpi_items.append(built_item)

    return VisualChart(
        id="chart_kpi_summary",
        chart_type="kpi_cards",
        title="Executive KPI Summary",
        subtitle="Key metrics calculated directly from numeric and category columns",
        insight=f"Showing {total_rows:,} records across {total_cols} columns ({completeness}% populated).",
        formula_note=f"Formulas: COUNT(rows), {_AGG_LABELS[focus_agg].upper()}/MIN/AVG/MAX.",
        config=ChartConfigSpec(
            y_col=focus_col,
            agg=focus_agg,
            supports_y=len(prof.measures) > 0,
            supports_agg=len(prof.measures) > 0,
            customized=override is not None,
        ),
        kpis=auto_kpis + custom_kpi_items,
    )


def _period_series(
    df: pd.DataFrame,
    prof: _ProfiledColumns,
    x_col: str,
    granularity: Granularity,
) -> tuple[pd.Series, str, bool, pd.Series | None]:
    """Turn the X column into chart groups.

    Date columns become periods (Daily / Monthly / Yearly, picked from the date span when
    granularity is "auto"). Returns (groups, period label, is_date, parsed dates or None).
    """
    is_date_x = x_col in prof.date_map
    dt_series: pd.Series | None = prof.date_map.get(x_col)
    if not is_date_x:
        parsed_try = _parse_datetime_fast(df[x_col])
        non_null_cnt = int(df[x_col].notna().sum())
        if non_null_cnt > 0 and int(parsed_try.notna().sum()) / non_null_cnt >= 0.75:
            dt_series = parsed_try
            is_date_x = True

    if not is_date_x or dt_series is None:
        return _resolve_dimension_series(df, prof, x_col), "By Category", False, None

    valid_dt = dt_series.dropna()
    if granularity == "auto" and not valid_dt.empty:
        span_days = int((valid_dt.max() - valid_dt.min()).days)
        granularity = "daily" if span_days <= 45 else ("monthly" if span_days <= 730 else "yearly")
    if granularity == "daily":
        gran, fmt = "Daily", "%Y-%m-%d"
    elif granularity == "yearly":
        gran, fmt = "Yearly", "%Y"
    else:
        gran, fmt = "Monthly", "%Y-%m"
    return dt_series.dt.strftime(fmt), gran, True, dt_series


def _period_label(key: object, gran: str) -> str:
    """'2024-01' -> 'Jan 2024' for monthly groups; other groups are shown as they are."""
    text = str(key)
    if gran == "Monthly" and re.match(r"^\d{4}-\d{2}$", text):
        return pd.Timestamp(f"{text}-01").strftime("%b %Y")
    return text


def _build_line_chart(
    df: pd.DataFrame,
    prof: _ProfiledColumns,
    *,
    chart_id: str = "chart_trend_line",
    override: ChartConfigOverride | None = None,
    custom_title: str | None = None,
    is_custom: bool = False,
    default_y: str | None = None,
    default_agg: AggFunc | None = None,
) -> VisualChart | None:
    default_x = prof.dates[0][0] if prof.dates else None
    x_col = override.x_col if override and override.x_col else default_x
    if not x_col or x_col not in df.columns:
        return None

    default_y = default_y or (prof.measures[0][0] if prof.measures else "__count__")
    y_col = override.y_col if override and override.y_col else default_y
    agg: AggFunc = (
        override.agg
        if override and override.agg
        else (default_agg or ("count" if y_col == "__count__" else "sum"))
    )
    granularity: Granularity = override.granularity if override and override.granularity else "auto"

    x_series, gran, is_date_x, dt_series = _period_series(df, prof, x_col, granularity)
    if is_date_x and dt_series is not None:
        valid_dt = dt_series.dropna()
        if valid_dt.empty or (not is_custom and override is None and valid_dt.nunique() < 2):
            return None
    sort_by_label = is_date_x

    m_name, m_series, prefix = _resolve_measure_series(df, prof, y_col)
    if m_series is None or agg == "count":
        frame = pd.DataFrame({"x": x_series}).dropna()
        grouped = frame.groupby("x", sort=sort_by_label).size()
        if not sort_by_label:
            grouped = grouped.head(20)
        metric_label = "Record Count" if m_series is None else f"Count of {m_name}"
        prefix = ""
        used_agg: AggFunc = "count"
    else:
        frame = pd.DataFrame({"x": x_series, "val": m_series}).dropna()
        if frame.empty:
            return None
        grouped = _aggregate_grouped(frame.groupby("x", sort=sort_by_label)["val"], agg)
        if not sort_by_label:
            grouped = grouped.head(20)
        metric_label = f"{_AGG_LABELS[agg]} {m_name}"
        used_agg = agg

    if len(grouped) < 1:
        return None

    data = [{"label": _period_label(idx, gran), "value": round(float(val), 2)} for idx, val in grouped.items()]
    grouped.index = [_period_label(idx, gran) for idx in grouped.index]
    peak_idx = grouped.idxmax()
    low_idx = grouped.idxmin()
    first_val = float(grouped.iloc[0])
    last_val = float(grouped.iloc[-1])
    pct_change = ((last_val - first_val) / abs(first_val) * 100.0) if first_val != 0 else 0.0
    direction = "up" if pct_change >= 0 else "down"

    return VisualChart(
        id=chart_id,
        chart_type="line",
        title=custom_title or f"{metric_label} Over {x_col} ({gran})",
        subtitle=f"{len(data)} point(s) plotted",
        insight=(
            f"Highest is {peak_idx} ({_fmt_num(float(grouped.loc[peak_idx]), prefix)}); "
            f"lowest is {low_idx} ({_fmt_num(float(grouped.loc[low_idx]), prefix)}). "
            f"Overall movement from {grouped.index[0]} to {grouped.index[-1]}: {direction} {abs(pct_change):.1f}%."
        ),
        formula_note=f"Formula: GROUP BY {gran.upper()}({x_col}), {used_agg.upper()}({m_name}).",
        x_label=x_col,
        y_label=metric_label,
        value_prefix=prefix,
        config=ChartConfigSpec(
            x_col=x_col,
            y_col=y_col,
            agg=used_agg,
            granularity=granularity,
            supports_x=True,
            supports_y=True,
            supports_agg=True,
            supports_granularity=is_date_x,
            customized=override is not None,
            is_custom=is_custom,
        ),
        data=data,
        series=[ChartSeries(key="value", label=metric_label)],
    )


def _build_category_bar_or_pie(
    df: pd.DataFrame,
    prof: _ProfiledColumns,
    *,
    chart_id: str,
    chart_type: str,
    default_x: str | None,
    default_y: str,
    default_agg: AggFunc,
    max_items: int,
    override: ChartConfigOverride | None = None,
    group_tail_other: bool = False,
    custom_title: str | None = None,
    is_custom: bool = False,
) -> VisualChart | None:
    x_col = override.x_col if override and override.x_col else default_x
    if not x_col:
        return None

    y_col = override.y_col if override and override.y_col else default_y
    agg: AggFunc = override.agg if override and override.agg else default_agg

    x_series = _resolve_dimension_series(df, prof, x_col)
    m_name, m_series, prefix = _resolve_measure_series(df, prof, y_col)

    if m_series is None or agg == "count":
        counts = x_series.dropna().value_counts()
        if counts.empty:
            return None
        metric_label = "Record Count" if m_series is None else f"Count of {m_name}"
        prefix = ""
        used_agg: AggFunc = "count"
        grouped = counts
    else:
        frame = pd.DataFrame({"x": x_series, "val": m_series}).dropna()
        if frame.empty:
            return None
        grouped = _aggregate_grouped(frame.groupby("x")["val"], agg).sort_values(ascending=False)
        metric_label = f"{_AGG_LABELS[agg]} {m_name}"
        used_agg = agg

    total_sum = float(grouped.sum()) or 1.0
    head_items = grouped.head(max_items)
    data = [
        {
            "label": str(k),
            "value": round(float(v), 2),
            "pct": round((float(v) / total_sum) * 100.0, 1),
        }
        for k, v in head_items.items()
    ]
    if group_tail_other and len(grouped) > max_items and used_agg in ("sum", "count"):
        other_val = float(grouped.iloc[max_items:].sum())
        data.append(
            {
                "label": "Other",
                "value": round(other_val, 2),
                "pct": round((other_val / total_sum) * 100.0, 1),
            }
        )

    top_k = str(head_items.index[0])
    top_v = float(head_items.iloc[0])
    top_pct = round((top_v / total_sum) * 100.0, 1)

    if chart_type == "horizontal_bar":
        if agg in ("sum", "count") and len(head_items) > 3:
            top3_pct = round((float(head_items.iloc[:3].sum()) / total_sum) * 100.0, 1)
            insight = f"#1 is '{top_k}' ({_fmt_num(top_v, prefix)}). Top 3 contribute {top3_pct}% of total."
        else:
            # Shares of a total only make sense for sums and counts (not averages, min, max, median).
            low_k = str(head_items.index[-1])
            low_v = float(head_items.iloc[-1])
            insight = (
                f"#1 is '{top_k}' ({_fmt_num(top_v, prefix)}); "
                f"lowest shown is '{low_k}' ({_fmt_num(low_v, prefix)})."
            )
        title = custom_title or f"Top {len(data)} {x_col} by {metric_label}"
        subtitle = f"Ranked descending by {metric_label}"
    elif chart_type in ("pie", "donut"):
        insight = f"'{top_k}' represents {top_pct}% ({_fmt_num(top_v, prefix)})."
        title = custom_title or f"{metric_label} Share by {x_col}"
        subtitle = f"Proportional breakdown across {len(data)} segment(s)"
    else:
        insight = f"'{top_k}' leads with {_fmt_num(top_v, prefix)} ({top_pct}% of shown total)."
        title = custom_title or f"{metric_label} by {x_col}"
        subtitle = f"Top {len(data)} {x_col} groups"

    return VisualChart(
        id=chart_id,
        chart_type=chart_type,  # type: ignore[arg-type]
        title=title,
        subtitle=subtitle,
        insight=insight,
        formula_note=f"Formula: GROUP BY {x_col}, {used_agg.upper()}({m_name}) ORDER BY DESC.",
        x_label=x_col,
        y_label=metric_label,
        value_prefix=prefix,
        config=ChartConfigSpec(
            x_col=x_col,
            y_col=y_col,
            agg=used_agg,
            supports_x=True,
            supports_y=True,
            supports_agg=True,
            customized=override is not None,
            is_custom=is_custom,
        ),
        data=data,
        series=[ChartSeries(key="value", label=metric_label)],
    )


def _build_combo_chart(
    df: pd.DataFrame,
    prof: _ProfiledColumns,
    *,
    chart_id: str = "chart_combo",
    default_x: str | None = None,
    override: ChartConfigOverride | None = None,
    custom_title: str | None = None,
    is_custom: bool = False,
) -> VisualChart | None:
    """Columns show one value (e.g. Total Revenue), the line a second one (e.g. Number of
    Records) for the same groups: dates become periods, text columns their Top 10."""
    x_col = override.x_col if override and override.x_col else default_x
    if not x_col or x_col not in df.columns:
        return None

    default_y = prof.measures[0][0] if prof.measures else "__count__"
    y_col = override.y_col if override and override.y_col else default_y
    agg: AggFunc = override.agg if override and override.agg else ("count" if y_col == "__count__" else "sum")
    line_col = override.line_col if override and override.line_col else "__count__"
    granularity: Granularity = override.granularity if override and override.granularity else "auto"

    x_series, gran, is_date_x, _ = _period_series(df, prof, x_col, granularity)

    bar_name, bar_series, bar_prefix = _resolve_measure_series(df, prof, y_col)
    line_name, line_series, line_prefix = _resolve_measure_series(df, prof, line_col)
    bar_agg: AggFunc = "count" if bar_series is None else agg
    # The line uses the same calculation as the columns, except that averages suit rates.
    line_agg: AggFunc = "count" if line_series is None else ("mean" if _prefers_average(line_name) else bar_agg)
    if bar_agg == "count":
        bar_prefix = ""
    if line_agg == "count":
        line_prefix = ""

    frame = pd.DataFrame(
        {
            "x": x_series,
            "bar": bar_series if bar_series is not None else 1.0,
            "line": line_series if line_series is not None else 1.0,
        }
    ).dropna(subset=["x"])
    if frame.empty:
        return None
    grouped = frame.groupby("x", sort=is_date_x)
    bars = _aggregate_grouped(grouped["bar"], bar_agg)
    lines = _aggregate_grouped(grouped["line"], line_agg)
    if not is_date_x:
        bars = bars.sort_values(ascending=False).head(10)
        lines = lines.reindex(bars.index)
    if len(bars) < 2 and not is_custom:
        return None
    if bars.empty:
        return None

    bar_label = "Number of Records" if bar_agg == "count" and bar_series is None else f"{_AGG_LABELS[bar_agg]} {bar_name}"
    line_label = (
        "Number of Records" if line_agg == "count" and line_series is None else f"{_AGG_LABELS[line_agg]} {line_name}"
    )
    if bar_label == line_label:
        return None

    if is_date_x:
        bars.index = [_period_label(k, gran) for k in bars.index]
        lines.index = bars.index
    data = [
        {
            "label": str(k),
            "value": round(float(bars.loc[k]), 2),
            "line": round(float(lines.loc[k]), 2) if pd.notna(lines.loc[k]) else None,
        }
        for k in bars.index
    ]
    peak_bar = bars.idxmax()
    peak_line = lines.idxmax() if lines.notna().any() else peak_bar
    group_word = gran.lower().replace("by category", "group") if is_date_x else x_col
    insight = (
        f"Highest {bar_label}: {peak_bar} ({_fmt_num(float(bars.loc[peak_bar]), bar_prefix)}). "
        f"{line_label} peaks in {peak_line} ({_fmt_num(float(lines.loc[peak_line]), line_prefix)})."
    )
    if bar_series is not None and bar_agg == "sum" and line_series is None:
        per_record = float(bars.sum()) / max(float(lines.sum()), 1.0)
        insight += f" Average per record: {_fmt_num(per_record, bar_prefix)}."

    x_title = f"{x_col} ({gran})" if is_date_x else x_col
    return VisualChart(
        id=chart_id,
        chart_type="combo",
        title=custom_title or f"{bar_label} & {line_label} by {x_title}",
        subtitle=(
            f"Columns: {bar_label} • Line: {line_label}"
            + ("" if is_date_x else f" • Top {len(data)} {group_word}")
        ),
        insight=insight,
        formula_note=(
            f"Formula: GROUP BY {gran.upper() + '(' + x_col + ')' if is_date_x else x_col}, "
            f"{bar_agg.upper()}({bar_name}) as columns, {line_agg.upper()}({line_name}) as line."
        ),
        x_label=x_col,
        y_label=bar_label,
        value_prefix=bar_prefix,
        secondary_prefix=line_prefix,
        config=ChartConfigSpec(
            x_col=x_col,
            y_col=y_col,
            agg=bar_agg,
            line_col=line_col,
            granularity=granularity,
            supports_x=True,
            supports_y=True,
            supports_agg=True,
            supports_granularity=is_date_x,
            customized=override is not None,
            is_custom=is_custom,
        ),
        data=data,
        series=[ChartSeries(key="value", label=bar_label), ChartSeries(key="line", label=line_label)],
    )


def _build_grouped_bar_chart(
    df: pd.DataFrame,
    prof: _ProfiledColumns,
    *,
    chart_id: str = "chart_grouped_crosstab",
    override: ChartConfigOverride | None = None,
    custom_title: str | None = None,
    is_custom: bool = False,
) -> VisualChart | None:
    dims: list[str] = [c[0] for c in prof.categories] + [b[0] for b in prof.booleans]
    default_x = dims[0] if len(dims) >= 1 else None
    default_series = dims[1] if len(dims) >= 2 else None

    x_col = override.x_col if override and override.x_col else default_x
    series_col = override.series_col if override and override.series_col else default_series
    if not x_col or not series_col:
        return None

    y_col = override.y_col if override and override.y_col else "__count__"
    agg: AggFunc = override.agg if override and override.agg else "count"

    dim_a = _resolve_dimension_series(df, prof, x_col)
    dim_b = _resolve_dimension_series(df, prof, series_col)

    top_a = [str(x) for x in dim_a.dropna().value_counts().head(6).index.tolist()]
    top_b = [str(x) for x in dim_b.dropna().value_counts().head(4).index.tolist()]
    if not top_a or not top_b:
        return None

    m_name, m_series, prefix = _resolve_measure_series(df, prof, y_col)
    if m_series is None or agg == "count":
        frame = pd.DataFrame({"a": dim_a.astype("string"), "b": dim_b.astype("string")}).dropna()
        frame = frame[frame["a"].isin(top_a) & frame["b"].isin(top_b)]
        if frame.empty:
            return None
        ct = pd.crosstab(frame["a"], frame["b"])
        metric_label = "Records"
        prefix = ""
        used_agg: AggFunc = "count"
    else:
        frame = pd.DataFrame(
            {"a": dim_a.astype("string"), "b": dim_b.astype("string"), "val": m_series}
        ).dropna()
        frame = frame[frame["a"].isin(top_a) & frame["b"].isin(top_b)]
        if frame.empty:
            return None
        ct = frame.pivot_table(index="a", columns="b", values="val", aggfunc=agg, fill_value=0.0)
        metric_label = f"{_AGG_LABELS[agg]} {m_name}"
        used_agg = agg

    for b_key in top_b:
        if b_key not in ct.columns:
            ct[b_key] = 0
    ct = ct[top_b]

    data = []
    best_pair = ("", "", float("-inf"))
    for row_key, row in ct.iterrows():
        rec: dict[str, object] = {"label": str(row_key)}
        for b_key in top_b:
            val = round(float(row[b_key]), 2)
            rec[b_key] = val
            if val > best_pair[2]:
                best_pair = (str(row_key), b_key, val)
        data.append(rec)

    return VisualChart(
        id=chart_id,
        chart_type="grouped_bar",
        title=custom_title or f"{metric_label}: {x_col} vs {series_col}",
        subtitle="Cross-tabulated comparison across top segments",
        insight=f"Highest combination is '{best_pair[0]}' + '{best_pair[1]}' ({_fmt_num(best_pair[2], prefix)}).",
        formula_note=f"Formula: CROSSTAB({x_col}, {series_col}) {used_agg.upper()}({m_name}).",
        x_label=x_col,
        y_label=metric_label,
        value_prefix=prefix,
        config=ChartConfigSpec(
            x_col=x_col,
            y_col=y_col,
            agg=used_agg,
            series_col=series_col,
            supports_x=True,
            supports_y=True,
            supports_agg=True,
            supports_series=True,
            customized=override is not None,
            is_custom=is_custom,
        ),
        data=data,
        series=[ChartSeries(key=b_key, label=b_key) for b_key in top_b],
    )


def _build_custom_chart(
    df: pd.DataFrame,
    prof: _ProfiledColumns,
    spec: CustomChartSpec,
    override: ChartConfigOverride | None = None,
) -> VisualChart | None:
    effective = ChartConfigOverride(
        x_col=override.x_col if override and override.x_col else spec.x_col,
        y_col=override.y_col if override and override.y_col else spec.y_col,
        agg=override.agg if override and override.agg else spec.agg,
        series_col=override.series_col if override and override.series_col else spec.series_col,
        line_col=override.line_col if override and override.line_col else spec.line_col,
        granularity=override.granularity if override and override.granularity else spec.granularity,
    )
    title = spec.title.strip() if spec.title and spec.title.strip() else None

    if spec.chart_type == "line":
        return _build_line_chart(df, prof, chart_id=spec.id, override=effective, custom_title=title, is_custom=True)
    if spec.chart_type == "combo":
        return _build_combo_chart(df, prof, chart_id=spec.id, override=effective, custom_title=title, is_custom=True)
    if spec.chart_type == "grouped_bar":
        return _build_grouped_bar_chart(df, prof, chart_id=spec.id, override=effective, custom_title=title, is_custom=True)

    max_items = 6 if spec.chart_type in ("pie", "donut") else 10
    return _build_category_bar_or_pie(
        df,
        prof,
        chart_id=spec.id,
        chart_type=spec.chart_type,
        default_x=effective.x_col,
        default_y=effective.y_col or "__count__",
        default_agg=effective.agg or "count",
        max_items=max_items,
        override=effective,
        group_tail_other=spec.chart_type in ("pie", "donut"),
        custom_title=title,
        is_custom=True,
    )


def build_visual_dashboard(
    df: pd.DataFrame,
    filename: str,
    *,
    date_filter: DateFilterSpec | None = None,
    slicers: dict[str, list[str]] | None = None,
    chart_overrides: dict[str, ChartConfigOverride] | None = None,
    custom_charts: list[CustomChartSpec] | None = None,
    custom_kpis: list[CustomKpiSpec] | None = None,
) -> VisualDashboardResponse:
    """Build KPI cards and business charts chosen from the column types, with filters and custom charts."""
    if df.shape[0] == 0 or df.shape[1] == 0:
        raise ValueError("Cannot generate visuals for an empty dataset.")

    overrides = chart_overrides or {}
    unfiltered_prof = _profile_dataframe(df)
    total_unfiltered = int(df.shape[0])
    all_col_options = _build_all_column_options(df, unfiltered_prof)
    slicer_options = _build_slicer_options(df, unfiltered_prof)

    # Check header comprehension across dataset columns
    understood_flags = [_is_header_understood(str(c)) for c in df.columns]
    understood_ratio = sum(1 for ok in understood_flags if ok) / max(len(understood_flags), 1)

    date_filter_options: list[DateRangeOption] = []
    for d_col, dt_s in unfiltered_prof.dates:
        valid = dt_s.dropna()
        if not valid.empty:
            date_filter_options.append(
                DateRangeOption(
                    column=d_col,
                    min_date=valid.min().strftime("%Y-%m-%d"),
                    max_date=valid.max().strftime("%Y-%m-%d"),
                )
            )

    filtered_df, active_df_filter, active_slicers = _apply_filters(
        df,
        date_filter,
        slicers,
        match_columns={
            **{name: s for name, s in unfiltered_prof.booleans},
            **{name: s for name, s, _ in unfiltered_prof.categories},
            **{name: s for name, s, _ in unfiltered_prof.rankables},
        },
        raw_columns={m[0] for m in unfiltered_prof.measures},
    )
    is_filtered = active_df_filter is not None or bool(active_slicers)
    # Column types come from the whole file, so charts keep the same shape while filtering.
    prof = _subset_profile(unfiltered_prof, filtered_df.index) if is_filtered else unfiltered_prof
    prof_for_meta = unfiltered_prof

    charts: list[VisualChart] = [
        _build_kpi_chart(
            filtered_df,
            prof,
            overrides.get("chart_kpi_summary"),
            custom_kpis=custom_kpis,
        )
    ]

    if filtered_df.shape[0] > 0:
        # Default charts are chosen from the column types found in the file:
        #   date + number      -> column + line chart by period, plus a trend line
        #   text with 4+ values -> Top 10 ranking (horizontal bar)
        #   text with <= 15     -> bar chart;  2-10 values -> donut share
        #   yes / no column     -> pie chart;  two small text columns -> grouped bar
        # Columns with clear business names (Product, City, Customer...) are preferred.
        def _pick(candidates: list[str], exclude: set[str]) -> str | None:
            pool = [c for c in candidates if c not in exclude]
            return next((c for c in pool if _is_header_understood(c)), None) or (pool[0] if pool else None)

        main_measure = prof.measures[0][0] if prof.measures else None
        main_agg: AggFunc = "count" if main_measure is None else ("mean" if _prefers_average(main_measure) else "sum")
        main_y = main_measure or "__count__"
        primary_date = next((name for name, s in prof.dates if s.dropna().nunique() >= 2), None)
        used_dims: set[str] = set()

        # Top 10 rankings: business columns first (Product, City...), and columns with more than
        # 10 values first, so small ones (e.g. 8 countries) are left for the bar / donut charts.
        rank_items = [(c[0], c[2]) for c in prof.categories if c[2] >= 4] + [(r[0], r[2]) for r in prof.rankables]
        rank_items.sort(key=lambda item: (not _has_ranking_hint(item[0]), item[1] <= 10))
        rank_pool = [name for name, _ in rank_items]

        # 1. Column + line: main value per period (or per Top 10 group when there is no date)
        combo_override = overrides.get("chart_combo")
        combo_x = primary_date or _pick(rank_pool, used_dims)
        combo_chart = None
        if (combo_x and main_measure) or (combo_override and combo_override.x_col):
            combo_chart = _build_combo_chart(
                filtered_df, prof, chart_id="chart_combo", default_x=combo_x, override=combo_override
            )
            if combo_chart:
                charts.append(combo_chart)
                if not primary_date and combo_x:
                    used_dims.add(combo_x)

        # 2. Trend line: a second value over time (e.g. Quantity), else the average of the main value
        line_override = overrides.get("chart_trend_line")
        if primary_date or (line_override and line_override.x_col):
            line_y, line_agg = main_y, main_agg
            if combo_chart is not None and main_measure:
                others = [m[0] for m in prof.measures[1:] if not _prefers_average(m[0])]
                qty_like = [m for m in others if any(h in m.lower() for h in ("qty", "quantity", "units"))]
                plain = [m for m in others if "price" not in m.lower()]
                if qty_like or plain:
                    line_y, line_agg = (qty_like or plain)[0], "sum"
                else:
                    line_y, line_agg = main_measure, "mean"
            line_chart = _build_line_chart(
                filtered_df,
                prof,
                chart_id="chart_trend_line",
                override=line_override,
                default_y=line_y,
                default_agg=line_agg,
            )
            if line_chart:
                charts.append(line_chart)

        # 3. Top 10 ranking (horizontal bar): Products / Cities / Customers by the main value
        hbar_override = overrides.get("chart_top_horizontal_bar")
        hbar_dim = _pick(rank_pool, used_dims)
        if hbar_dim or (hbar_override and hbar_override.x_col):
            hbar_chart = _build_category_bar_or_pie(
                filtered_df,
                prof,
                chart_id="chart_top_horizontal_bar",
                chart_type="horizontal_bar",
                default_x=hbar_dim,
                default_y=main_y,
                default_agg=main_agg,
                max_items=10,
                override=hbar_override,
            )
            if hbar_chart:
                charts.append(hbar_chart)
                if hbar_dim:
                    used_dims.add(hbar_dim)

        # 4. Bar: a small category (up to 15 values) compared on the main value
        bar_override = overrides.get("chart_category_bar")
        bar_dim = _pick([c[0] for c in prof.categories if c[2] <= 15], used_dims)
        if bar_dim or (bar_override and bar_override.x_col):
            bar_chart = _build_category_bar_or_pie(
                filtered_df,
                prof,
                chart_id="chart_category_bar",
                chart_type="bar",
                default_x=bar_dim,
                default_y=main_y,
                default_agg=main_agg,
                max_items=15,
                override=bar_override,
            )
            if bar_chart:
                charts.append(bar_chart)
                if bar_dim:
                    used_dims.add(bar_dim)

        # 5. Donut: share of records for a category with 2-10 values
        donut_override = overrides.get("chart_share_donut")
        donut_dim = _pick([c[0] for c in prof.categories if 2 <= c[2] <= 10], used_dims)
        if donut_dim or (donut_override and donut_override.x_col):
            donut_chart = _build_category_bar_or_pie(
                filtered_df,
                prof,
                chart_id="chart_share_donut",
                chart_type="donut",
                default_x=donut_dim,
                default_y="__count__",
                default_agg="count",
                max_items=6,
                override=donut_override,
                group_tail_other=True,
            )
            if donut_chart:
                charts.append(donut_chart)
                if donut_dim:
                    used_dims.add(donut_dim)

        # 6. Pie: Yes / No split (e.g. Is Verified, Is Active)
        pie_override = overrides.get("chart_breakdown_pie")
        pie_dim = prof.booleans[0][0] if prof.booleans else None
        if pie_dim or (pie_override and pie_override.x_col):
            pie_chart = _build_category_bar_or_pie(
                filtered_df,
                prof,
                chart_id="chart_breakdown_pie",
                chart_type="pie",
                default_x=pie_dim,
                default_y="__count__",
                default_agg="count",
                max_items=6,
                override=pie_override,
                group_tail_other=True,
            )
            if pie_chart:
                charts.append(pie_chart)

        # 7. Grouped bar: two small categories side by side
        grouped_override = overrides.get("chart_grouped_crosstab")
        small_dims = [c[0] for c in prof.categories if c[2] <= 15] + [b[0] for b in prof.booleans]
        if len(small_dims) >= 2 or (grouped_override and grouped_override.x_col and grouped_override.series_col):
            grouped_chart = _build_grouped_bar_chart(
                filtered_df, prof, chart_id="chart_grouped_crosstab", override=grouped_override
            )
            if grouped_chart:
                charts.append(grouped_chart)

        # Append user-created custom charts (1 by 1)
        for spec in custom_charts or []:
            built_custom = _build_custom_chart(filtered_df, prof, spec, overrides.get(spec.id))
            if built_custom:
                charts.append(built_custom)

    if prof.derived_measure and prof.derived_formula:
        note = f" {prof.derived_measure} = {prof.derived_formula} (calculated per row)."
        for chart in charts:
            if chart.chart_type != "kpi_cards" and f"({prof.derived_measure})" in chart.formula_note:
                chart.formula_note += note

    # Determine if column headers are complicated/unclear
    auto_visual_count = len([c for c in charts if c.chart_type != "kpi_cards" and not c.config.is_custom])
    headers_complicated = understood_ratio < 0.6 or auto_visual_count < 2
    guidance_message = (
        "These column headers look complicated or unfamiliar to me. Since you are familiar with your data, please customize the charts above or create charts one by one below by selecting the columns you want."
        if headers_complicated
        else None
    )

    return VisualDashboardResponse(
        filename=filename,
        row_count=int(filtered_df.shape[0]),
        total_rows_unfiltered=total_unfiltered,
        col_count=int(df.shape[1]),
        headers_complicated=headers_complicated,
        guidance_message=guidance_message,
        detected_measures=[m[0] for m in prof_for_meta.measures],
        detected_dates=[d[0] for d in prof_for_meta.dates],
        detected_categories=[c[0] for c in prof_for_meta.categories],
        detected_booleans=[b[0] for b in prof_for_meta.booleans],
        date_filter_options=date_filter_options,
        slicer_options=slicer_options,
        all_columns=all_col_options,
        active_date_filter=active_df_filter,
        active_slicers=active_slicers,
        charts=charts,
    )
