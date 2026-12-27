"""Export service: multi-sheet .xlsx, .csv, or both (.zip), with formula-injection protection."""

from __future__ import annotations

import re
import zipfile
from pathlib import Path
from typing import Literal

import pandas as pd


ExportFormat = Literal["xlsx", "csv", "both"]

_SAFE_NEGATIVE_NUM_RE = re.compile(
    r"^-\s*(?:[A-Z]{2,4}\s+)?[\$\u20b9\u20ac\u00a3\u00a5\u20a9]?\s*\d[\d,]*(?:\.\d+)?$"
)
_FORMULA_START_CHARS = ("=", "+", "@", "\t", "\r")

# xlsxwriter writes large sheets much faster than openpyxl. It must never turn text into
# formulas, hyperlinks, or numbers: cells are written exactly as they appear in the app.
_XLSX_ENGINE_KWARGS = {
    "options": {
        "strings_to_formulas": False,
        "strings_to_urls": False,
        "strings_to_numbers": False,
    }
}
_MIN_COL_WIDTH = 12
_MAX_COL_WIDTH = 48
_WIDTH_SAMPLE_ROWS = 200


def sanitize_formula_value(value: object) -> object:
    """Neutralize potential CSV/Excel formula injection payloads while keeping safe negative numbers."""
    if not isinstance(value, str) or value == "":
        return value
    if value.startswith(_FORMULA_START_CHARS):
        return "'" + value
    if value.startswith("-") and not _SAFE_NEGATIVE_NUM_RE.match(value):
        return "'" + value
    return value


def prepare_safe_export_df(df: pd.DataFrame) -> pd.DataFrame:
    """Return a DataFrame copy safe for Excel/CSV export (tz-naive + formula-injection guarded)."""
    out = df.copy()
    out.columns = [str(sanitize_formula_value(str(c))) for c in out.columns]

    for col in out.columns:
        series = out[col]
        if isinstance(series.dtype, pd.DatetimeTZDtype):
            out[col] = series.dt.tz_localize(None)
        elif pd.api.types.is_string_dtype(series) or series.dtype == object:
            # Check each distinct value once; only rewrite the column if something needs escaping.
            mapping = {v: sanitize_formula_value(v) for v in pd.unique(series.dropna())}
            if any(mapping[k] is not k for k in mapping):
                out[col] = series.map(mapping)
    return out


def _write_excel_sheet(writer: pd.ExcelWriter, sheet_name: str, df: pd.DataFrame) -> None:
    """Write one sheet with readable column widths and a frozen header row."""
    if df.shape[1] == 0:
        # Keep empty worksheets so the exported workbook has the same sheets as the upload.
        writer.book.add_worksheet(sheet_name)
        return

    safe_df = prepare_safe_export_df(df)
    safe_df.to_excel(writer, index=False, sheet_name=sheet_name)
    worksheet = writer.sheets[sheet_name]
    worksheet.freeze_panes(1, 0)

    sample = safe_df.head(_WIDTH_SAMPLE_ROWS)
    for idx, col_name in enumerate(safe_df.columns):
        lengths = sample[col_name].dropna().astype(str).str.len()
        longest = max(len(str(col_name)), int(lengths.max()) if not lengths.empty else 0)
        worksheet.set_column(idx, idx, min(max(longest + 3, _MIN_COL_WIDTH), _MAX_COL_WIDTH))


def write_export_artifact(
    df: pd.DataFrame,
    *,
    original_filename: str,
    export_dir: Path,
    fmt: ExportFormat,
    sheets_to_export: dict[str, pd.DataFrame] | None = None,
) -> tuple[Path, str, str]:
    """Generate the requested export file (.xlsx with all sheets, .csv, or .zip) in export_dir."""
    stem = Path(original_filename).stem
    xlsx_name = f"{stem}_cleaned.xlsx"
    csv_name = f"{stem}_cleaned.csv"
    zip_name = f"{stem}_cleaned_bundle.zip"

    export_dir.mkdir(parents=True, exist_ok=True)
    xlsx_path = export_dir / xlsx_name
    csv_path = export_dir / csv_name

    if fmt in ("xlsx", "both"):
        sheets_map = sheets_to_export if sheets_to_export else {"Cleaned_Data": df}
        with pd.ExcelWriter(xlsx_path, engine="xlsxwriter", engine_kwargs=_XLSX_ENGINE_KWARGS) as writer:
            for sheet_name, sheet_df in sheets_map.items():
                _write_excel_sheet(writer, sheet_name[:31], sheet_df)

    if fmt in ("csv", "both"):
        prepare_safe_export_df(df).to_csv(csv_path, index=False, encoding="utf-8-sig")

    if fmt == "xlsx":
        return (
            xlsx_path,
            xlsx_name,
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )
    if fmt == "csv":
        return csv_path, csv_name, "text/csv; charset=utf-8"

    zip_path = export_dir / zip_name
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.write(xlsx_path, arcname=xlsx_name)
        zf.write(csv_path, arcname=csv_name)
    xlsx_path.unlink(missing_ok=True)
    csv_path.unlink(missing_ok=True)
    return zip_path, zip_name, "application/zip"
