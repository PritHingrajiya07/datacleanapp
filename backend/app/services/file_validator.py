"""Strict file-content validation, sanitization, and leading-zero-safe dataset loading."""

from __future__ import annotations

import csv
import datetime as dt
import io
import re
import zipfile
from pathlib import Path
from typing import Literal

import openpyxl
import pandas as pd

from app.config import MAX_COLS, MAX_ROWS, MAX_UPLOAD_BYTES


FileFormat = Literal["excel", "csv"]
EXCEL_EXTENSIONS = (".xlsx", ".xlsm", ".xls", ".xlsb")
_OLE2_SIGNATURE = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"
_CSV_ENCODINGS = ("utf-8-sig", "utf-8", "cp1252", "latin1")
_CSV_DELIMITERS = (",", ";", "\t", "|")
_KNOWN_BINARY_SIGNATURES = (
    b"PK\x03\x04",
    _OLE2_SIGNATURE,
    b"%PDF-",
    b"\x89PNG\r\n\x1a\n",
    b"\xff\xd8\xff",
    b"GIF8",
    b"MZ",
    b"\x7fELF",
)


class FileValidationError(ValueError):
    """Raised when uploaded file bytes, structure, encoding, or headers are invalid."""


class EmptySheetError(FileValidationError):
    """Raised when a worksheet has no header row or no data at all."""


def sanitize_filename(raw_name: str | None) -> str:
    """Strip paths and unsafe characters from an uploaded filename."""
    base = Path(raw_name or "dataset.csv").name
    stem = Path(base).stem
    ext = Path(base).suffix.lower()
    safe_stem = re.sub(r"[^A-Za-z0-9._-]+", "_", stem).strip("._-") or "dataset"
    return f"{safe_stem[:100]}{ext}"


def detect_format_from_name(filename: str) -> FileFormat:
    """Validate file extension and map to 'excel' or 'csv'."""
    ext = Path(filename).suffix.lower()
    if ext in EXCEL_EXTENSIONS:
        return "excel"
    if ext == ".csv":
        return "csv"
    raise FileValidationError(
        f"Unsupported file type '{ext or '(none)'}'. Please upload a .xlsx, .xlsm, .xls, .xlsb, or .csv file."
    )


def _check_duplicate_headers(raw_headers: list[str]) -> None:
    """Detect blank or duplicate column headers before pandas auto-renames them."""
    seen: dict[str, int] = {}
    duplicates: list[str] = []
    for idx, h in enumerate(raw_headers, start=1):
        name = str(h).strip()
        if not name:
            raise FileValidationError(
                f"Column #{idx} has an empty header name. Please give every column a unique name before uploading."
            )
        if name in seen:
            if name not in duplicates:
                duplicates.append(name)
        else:
            seen[name] = idx

    if duplicates:
        raise FileValidationError(
            f"Duplicate column name(s) detected: {', '.join(repr(d) for d in duplicates)}. "
            "Please ensure every column header is unique."
        )


def _validate_excel_bytes(raw_bytes: bytes, ext: str) -> None:
    """Verify Excel magic bytes and container structure for .xlsx, .xlsm, .xlsb, or .xls."""
    if ext == ".xls":
        if not raw_bytes.startswith(_OLE2_SIGNATURE):
            raise FileValidationError(
                "This file does not appear to be a valid Excel (.xls) workbook. "
                "If it is HTML or text exported with a .xls extension, re-save it as .xlsx or .csv."
            )
        return

    if not raw_bytes.startswith(b"PK\x03\x04"):
        raise FileValidationError(
            f"This file does not appear to be a valid Excel ({ext}) workbook (invalid file signature)."
        )
    try:
        with zipfile.ZipFile(io.BytesIO(raw_bytes)) as zf:
            names = set(zf.namelist())
            if "[Content_Types].xml" not in names or not any(n.startswith("xl/") for n in names):
                raise FileValidationError(
                    f"Corrupt or unsupported {ext} archive: missing required Excel workbook structure."
                )
    except zipfile.BadZipFile as exc:
        raise FileValidationError(f"The {ext} file appears corrupt and cannot be opened: {exc}") from exc


def _decode_csv_bytes(raw_bytes: bytes) -> str:
    """Verify CSV bytes are text (not binary/disguised archive) and decode cleanly."""
    head = raw_bytes[:16]
    for sig in _KNOWN_BINARY_SIGNATURES:
        if head.startswith(sig):
            raise FileValidationError(
                "This file contains binary data rather than plain CSV text. If it is an Excel file, save or upload it as .xlsx."
            )
    if raw_bytes.startswith((b"\xff\xfe", b"\xfe\xff")):
        try:
            return raw_bytes.decode("utf-16")
        except UnicodeDecodeError as exc:
            raise FileValidationError(
                "Unable to decode this UTF-16 CSV file. Please save it using UTF-8 or Windows-1252 encoding and try again."
            ) from exc
    if b"\x00" in raw_bytes[:8192]:
        raise FileValidationError("This file contains binary null bytes and is not a valid CSV file.")

    for enc in _CSV_ENCODINGS:
        try:
            return raw_bytes.decode(enc)
        except UnicodeDecodeError:
            continue

    raise FileValidationError(
        "Unable to decode this CSV file. Please save it using UTF-8 or Windows-1252 encoding and try again."
    )


def _cell_to_safe_value(value: object) -> object:
    """Convert an openpyxl cell value without losing leading zeros, dates, or long ID precision."""
    if value is None:
        return pd.NA
    if isinstance(value, bool):
        return value
    if isinstance(value, dt.datetime):
        if value.hour == 0 and value.minute == 0 and value.second == 0:
            return value.strftime("%Y-%m-%d")
        return value.strftime("%Y-%m-%d %H:%M:%S")
    if isinstance(value, dt.date):
        return value.strftime("%Y-%m-%d")
    if isinstance(value, int):
        # Preserve long numeric IDs (> 11 digits) as strings so JSON/JS never loses precision.
        return str(value) if len(str(abs(value))) >= 12 else value
    if isinstance(value, float):
        if pd.isna(value):
            return pd.NA
        if value.is_integer() and len(str(abs(int(value)))) >= 12:
            return str(int(value))
        return value
    return str(value)


def _finalize_excel_dataframe(
    header_row: list[object],
    raw_data_rows: list[list[object]],
    target_sheet: str,
) -> pd.DataFrame:
    """Validate headers, enforce limits, and preserve leading zeros & long IDs across Excel engines."""
    raw_headers = list(header_row)
    while raw_headers and (raw_headers[-1] is None or str(raw_headers[-1]).strip() == ""):
        raw_headers.pop()

    if not raw_headers:
        raise EmptySheetError(f"Worksheet '{target_sheet}' is empty.")
    if len(raw_headers) > MAX_COLS:
        raise FileValidationError(f"Worksheet exceeds the maximum supported limit of {MAX_COLS} columns.")

    headers = [str(h).strip() if h is not None else "" for h in raw_headers]
    _check_duplicate_headers(headers)

    num_cols = len(headers)
    data_rows: list[list[object]] = []
    for idx, row in enumerate(raw_data_rows, start=1):
        if idx > MAX_ROWS:
            raise FileValidationError(
                f"Worksheet exceeds the maximum limit of {MAX_ROWS:,} rows."
            )
        padded = list(row[:num_cols]) + [None] * max(0, num_cols - len(row))
        data_rows.append([_cell_to_safe_value(v) for v in padded])

    if not data_rows:
        df = pd.DataFrame(columns=headers)
    else:
        df = pd.DataFrame(data_rows, columns=headers)

    for col in df.columns:
        non_null = [v for v in df[col].tolist() if not pd.isna(v)]
        if non_null and any(isinstance(v, str) for v in non_null):
            df[col] = pd.Series(
                [pd.NA if pd.isna(v) else str(v) for v in df[col].tolist()],
                index=df.index,
                dtype="string",
            )
        elif non_null and all(isinstance(v, int) and not isinstance(v, bool) for v in non_null):
            df[col] = pd.Series(df[col].tolist(), index=df.index, dtype="Int64")
        elif non_null and all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in non_null):
            # Decimal columns with blank cells would otherwise become generic 'object' text columns.
            df[col] = pd.Series(
                [pd.NA if pd.isna(v) else float(v) for v in df[col].tolist()],
                index=df.index,
                dtype="Float64",
            )
        elif non_null and all(isinstance(v, bool) for v in non_null):
            df[col] = pd.Series(df[col].tolist(), index=df.index, dtype="boolean")

    return df


def _read_excel_rows_openpyxl(
    file_path: Path, sheet_name: str | None = None
) -> tuple[list[object], list[list[object]], str, list[str]]:
    wb = None
    try:
        with open(file_path, "rb") as fh:
            try:
                wb = openpyxl.load_workbook(fh, read_only=True, data_only=True)
            except Exception as exc:
                raise FileValidationError(f"Could not open Excel workbook: {exc}") from exc

            sheets = list(wb.sheetnames)
            if not sheets:
                raise FileValidationError("The Excel workbook contains no worksheets.")

            target_sheet = sheet_name or sheets[0]
            if target_sheet not in sheets:
                raise FileValidationError(f"Worksheet '{target_sheet}' was not found in the workbook.")

            ws = wb[target_sheet]
            if not hasattr(ws, "iter_rows"):
                return [], [], target_sheet, sheets
            row_iter = ws.iter_rows(values_only=True)
            header_row = next(row_iter, None)
            if header_row is None:
                return [], [], target_sheet, sheets

            data_rows: list[list[object]] = []
            for idx, row in enumerate(row_iter, start=1):
                if idx > MAX_ROWS:
                    raise FileValidationError(f"Worksheet exceeds the maximum limit of {MAX_ROWS:,} rows.")
                data_rows.append(list(row))
            return list(header_row), data_rows, target_sheet, sheets
    finally:
        if wb is not None:
            wb.close()


def _read_excel_rows_xlrd(
    file_path: Path, sheet_name: str | None = None
) -> tuple[list[object], list[list[object]], str, list[str]]:
    import xlrd

    try:
        wb = xlrd.open_workbook(filename=str(file_path))
    except Exception as exc:
        raise FileValidationError(f"Could not open legacy .xls workbook: {exc}") from exc

    try:
        sheets = list(wb.sheet_names())
        if not sheets:
            raise FileValidationError("The Excel workbook contains no worksheets.")

        target_sheet = sheet_name or sheets[0]
        if target_sheet not in sheets:
            raise FileValidationError(f"Worksheet '{target_sheet}' was not found in the workbook.")

        ws = wb.sheet_by_name(target_sheet)
        if ws.nrows == 0:
            return [], [], target_sheet, sheets
        if ws.nrows - 1 > MAX_ROWS:
            raise FileValidationError(f"Worksheet exceeds the maximum limit of {MAX_ROWS:,} rows.")

        def _xlrd_cell_value(cell: xlrd.sheet.Cell) -> object:
            if cell.ctype in (xlrd.XL_CELL_EMPTY, xlrd.XL_CELL_BLANK, xlrd.XL_CELL_ERROR):
                return None
            if cell.ctype == xlrd.XL_CELL_DATE:
                try:
                    return xlrd.xldate_as_datetime(cell.value, wb.datemode)
                except Exception:
                    return cell.value
            if cell.ctype == xlrd.XL_CELL_BOOLEAN:
                return bool(cell.value)
            if cell.ctype == xlrd.XL_CELL_NUMBER:
                val = float(cell.value)
                return int(val) if val.is_integer() else val
            return cell.value

        all_rows = [[_xlrd_cell_value(ws.cell(r, c)) for c in range(ws.ncols)] for r in range(ws.nrows)]
        return all_rows[0], all_rows[1:], target_sheet, sheets
    finally:
        wb.release_resources()


def _read_excel_rows_pyxlsb(
    file_path: Path, sheet_name: str | None = None
) -> tuple[list[object], list[list[object]], str, list[str]]:
    import pyxlsb

    try:
        with pyxlsb.open_workbook(str(file_path)) as wb:
            sheets = list(wb.sheets)
            if not sheets:
                raise FileValidationError("The Excel workbook contains no worksheets.")

            target_sheet = sheet_name or sheets[0]
            if target_sheet not in sheets:
                raise FileValidationError(f"Worksheet '{target_sheet}' was not found in the workbook.")

            with wb.get_sheet(target_sheet) as ws:
                row_iter = ws.rows(sparse=False)
                first_row = next(row_iter, None)
                if first_row is None:
                    return [], [], target_sheet, sheets

                header_row = [cell.v for cell in first_row]
                data_rows: list[list[object]] = []
                for idx, row in enumerate(row_iter, start=1):
                    if idx > MAX_ROWS:
                        raise FileValidationError(f"Worksheet exceeds the maximum limit of {MAX_ROWS:,} rows.")
                    vals: list[object] = []
                    for cell in row:
                        v = cell.v
                        if isinstance(v, float) and v.is_integer():
                            v = int(v)
                        vals.append(v)
                    data_rows.append(vals)
                return header_row, data_rows, target_sheet, sheets
    except FileValidationError:
        raise
    except Exception as exc:
        raise FileValidationError(f"Could not open binary .xlsb workbook: {exc}") from exc


def _load_excel_from_path(file_path: Path, sheet_name: str | None = None) -> tuple[pd.DataFrame, str, list[str]]:
    """Read an Excel sheet (.xlsx, .xlsm, .xls, .xlsb) while preserving leading zeros and long IDs."""
    ext = file_path.suffix.lower()
    if ext == ".xls":
        read_rows = _read_excel_rows_xlrd
    elif ext == ".xlsb":
        read_rows = _read_excel_rows_pyxlsb
    else:
        read_rows = _read_excel_rows_openpyxl

    header_row, data_rows, target_sheet, sheets = read_rows(file_path, sheet_name)
    try:
        return _finalize_excel_dataframe(header_row, data_rows, target_sheet), target_sheet, sheets
    except EmptySheetError:
        if sheet_name is not None:
            raise

    # No sheet was requested and the first one is empty: open the first sheet that has data.
    for candidate in sheets:
        if candidate == target_sheet:
            continue
        header_row, data_rows, _, _ = read_rows(file_path, candidate)
        try:
            return _finalize_excel_dataframe(header_row, data_rows, candidate), candidate, sheets
        except EmptySheetError:
            continue
    raise EmptySheetError("Every worksheet in this workbook is empty. Add data to at least one sheet and try again.")


def _detect_csv_delimiter(text: str) -> str:
    """Pick the delimiter (comma, semicolon, tab, or pipe) that splits the first lines most consistently.

    European Excel versions save "CSV" files with semicolons, which would otherwise load as one column.
    """
    sample_lines = text.splitlines()[:25]
    best, best_cols = ",", 1
    for delim in _CSV_DELIMITERS:
        try:
            rows = [r for r in csv.reader(io.StringIO("\n".join(sample_lines)), delimiter=delim) if r]
        except csv.Error:
            continue
        if not rows:
            continue
        header_cols = len(rows[0])
        if header_cols <= 1:
            continue
        consistent = sum(1 for r in rows if len(r) == header_cols) / len(rows)
        if consistent >= 0.8 and header_cols > best_cols:
            best, best_cols = delim, header_cols
    return best


def _check_row_lengths(text: str, delimiter: str, header_len: int) -> None:
    """Reject rows with extra non-empty values; pandas would otherwise silently shift every column."""
    reader = csv.reader(io.StringIO(text), delimiter=delimiter)
    next(reader, None)
    for line_no, row in enumerate(reader, start=2):
        if len(row) > header_len and any(cell.strip() for cell in row[header_len:]):
            raise FileValidationError(
                f"Row {line_no} has {len(row)} values but the header has only {header_len} columns. "
                "This usually means a value contains an unquoted comma. Fix that row (or wrap the value "
                "in double quotes) and upload again."
            )


def _load_csv_from_bytes(raw_bytes: bytes) -> pd.DataFrame:
    """Decode and parse CSV bytes with dtype=str so leading zeros and long IDs never get stripped."""
    text = _decode_csv_bytes(raw_bytes).replace("\r\n", "\n").replace("\r", "\n")
    if not text.strip():
        raise FileValidationError("The CSV file is empty.")

    delimiter = _detect_csv_delimiter(text)
    reader = csv.reader(io.StringIO(text), delimiter=delimiter)
    try:
        header_row = next(reader)
    except StopIteration as exc:
        raise FileValidationError("The CSV file contains no header row.") from exc

    if not header_row:
        raise FileValidationError("The CSV file has no column headers.")
    if len(header_row) > MAX_COLS:
        raise FileValidationError(f"CSV exceeds the maximum supported limit of {MAX_COLS} columns.")

    _check_duplicate_headers([h.strip() for h in header_row])
    clean_headers = [h.strip() for h in header_row]
    _check_row_lengths(text, delimiter, len(header_row))

    try:
        df = pd.read_csv(
            io.StringIO(text),
            sep=delimiter,
            index_col=False,
            dtype=str,
            keep_default_na=True,
            na_values=["", "NA", "N/A", "null", "NULL", "None", "nan", "NaN"],
        )
    except pd.errors.EmptyDataError as exc:
        raise FileValidationError("The CSV file is empty.") from exc
    except pd.errors.ParserError as exc:
        raise FileValidationError(f"Malformed CSV formatting: {exc}") from exc

    if len(df) > MAX_ROWS:
        raise FileValidationError(f"CSV exceeds the maximum limit of {MAX_ROWS:,} rows.")

    df.columns = clean_headers
    for col in df.columns:
        df[col] = df[col].astype("string")
    return df


def validate_and_load_upload(
    raw_bytes: bytes,
    filename: str,
    target_dir: Path,
    *,
    sheet_name: str | None = None,
) -> tuple[pd.DataFrame, FileFormat, Path, str | None, list[str]]:
    """Validate size, content, encoding, headers, and load dataset into a DataFrame."""
    safe_name = sanitize_filename(filename)
    file_format = detect_format_from_name(safe_name)

    if len(raw_bytes) == 0:
        raise FileValidationError("The uploaded file is empty (0 bytes).")
    if len(raw_bytes) > MAX_UPLOAD_BYTES:
        mb = MAX_UPLOAD_BYTES // (1024 * 1024)
        raise FileValidationError(f"File exceeds the maximum allowed size of {mb} MB.")

    target_dir.mkdir(parents=True, exist_ok=True)
    saved_path = target_dir / safe_name

    if file_format == "excel":
        _validate_excel_bytes(raw_bytes, saved_path.suffix.lower())
        saved_path.write_bytes(raw_bytes)
        df, active_sheet, sheets = _load_excel_from_path(saved_path, sheet_name=sheet_name)
        return df, file_format, saved_path, active_sheet, sheets

    df = _load_csv_from_bytes(raw_bytes)
    saved_path.write_bytes(raw_bytes)
    return df, file_format, saved_path, None, []


def reload_excel_sheet(saved_path: Path, sheet_name: str) -> tuple[pd.DataFrame, str, list[str]]:
    """Load a different sheet from an already-validated Excel file in the session."""
    return _load_excel_from_path(saved_path, sheet_name=sheet_name)
