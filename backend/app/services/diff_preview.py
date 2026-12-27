"""Server-side pagination, search, sorting, and dry-run diff preview calculator."""

from __future__ import annotations

import datetime as dt
import math
from typing import Any

import numpy as np
import pandas as pd

from app.models.schemas import ChangedCell, PreviewDiffResponse
from app.services.session_store import build_column_schemas


_MAX_CHANGED_CELLS = 1500


def serialize_scalar(value: Any) -> Any:
    """Convert pandas/numpy/datetime scalar into JSON-safe value preserving long IDs."""
    if value is None:
        return None
    try:
        if pd.isna(value):
            return None
    except (TypeError, ValueError):
        pass

    if isinstance(value, (pd.Timestamp, dt.datetime)):
        if value.hour == 0 and value.minute == 0 and value.second == 0:
            return value.strftime("%Y-%m-%d")
        return value.strftime("%Y-%m-%d %H:%M:%S")
    if isinstance(value, dt.date):
        return value.strftime("%Y-%m-%d")
    if isinstance(value, bool):
        return value
    if hasattr(value, "item"):
        value = value.item()
    if isinstance(value, int):
        # Keep numbers larger than JS MAX_SAFE_INTEGER as strings
        return str(value) if abs(value) > 9007199254740991 else value
    if isinstance(value, float):
        if math.isnan(value) or math.isinf(value):
            return None
        return value
    return str(value)


def query_dataframe_page(
    df: pd.DataFrame,
    *,
    page: int = 1,
    page_size: int = 100,
    position: str = "top",
    sort_by: str | None = None,
    sort_dir: str = "asc",
    search: str = "",
    column_filters: dict[str, list[str] | str] | None = None,
) -> tuple[list[dict[str, Any]], int, int]:
    """Filter, sort, and slice top/bottom or paginated rows server-side, returning rows with __row_index."""
    total_rows = len(df)
    if total_rows == 0:
        return [], 0, 0

    work = df.copy()
    work["__row_index"] = range(total_rows)

    if column_filters:
        for col_name, raw_filter in column_filters.items():
            if col_name not in df.columns:
                continue
            if isinstance(raw_filter, list):
                selected = [str(v) for v in raw_filter]
                if not selected:
                    continue
                include_missing = "__MISSING__" in selected
                selected_set = {v for v in selected if v != "__MISSING__"}

                def _match_cell(val: object) -> bool:
                    if pd.isna(val):
                        return include_missing
                    s = serialize_scalar(val)
                    if s is None or s == "":
                        return include_missing
                    return str(s) in selected_set

                work = work.loc[work[col_name].map(_match_cell)]
            else:
                fq = str(raw_filter).strip().lower()
                if not fq:
                    continue
                if fq == "<missing>":
                    work = work.loc[work[col_name].isna()]
                else:
                    col_text = work[col_name].map(lambda v: "" if pd.isna(v) else str(v).lower())
                    work = work.loc[col_text.str.contains(fq, regex=False)]

    q = search.strip().lower()
    if q:
        mask = pd.Series(False, index=work.index)
        for col in df.columns:
            col_text = work[col].astype("string").fillna("").str.lower()
            mask = mask | col_text.str.contains(q, regex=False).fillna(False).astype(bool)
        work = work.loc[mask]

    filtered_rows = len(work)

    if sort_by and sort_by in df.columns:
        ascending = sort_dir.lower() != "desc"
        try:
            work = work.sort_values(by=sort_by, ascending=ascending, kind="mergesort", na_position="last")
        except TypeError:
            sort_key = work[sort_by].map(lambda v: "" if pd.isna(v) else str(v).lower())
            work = work.assign(__sort_key=sort_key).sort_values(
                by="__sort_key", ascending=ascending, kind="mergesort"
            ).drop(columns=["__sort_key"])

    if position == "bottom":
        page_df = work.iloc[-page_size:]
    else:
        start = (page - 1) * page_size
        end = start + page_size
        page_df = work.iloc[start:end]

    rows: list[dict[str, Any]] = []
    cols = list(df.columns)
    row_indices = page_df["__row_index"].tolist()
    for pos, row in enumerate(page_df[cols].itertuples(index=False, name=None)):
        record: dict[str, Any] = {"__row_index": int(row_indices[pos])}
        for col_idx, col_name in enumerate(cols):
            record[str(col_name)] = serialize_scalar(row[col_idx])
        rows.append(record)

    return rows, total_rows, filtered_rows


def _values_equal(a: Any, b: Any) -> bool:
    """Compare two serialized cell values safely."""
    if a is None and b is None:
        return True
    if a is None or b is None:
        return False
    return a == b


_NA_SENTINEL = object()


def _changed_positions(before: pd.Series, after: pd.Series) -> list[int]:
    """Return row positions whose displayed value differs between two equally long Series.

    A fast vectorized comparison finds candidate rows; only those are checked with the exact
    JSON serialization the table uses, so large columns are compared in a fraction of the time.
    """
    if before.equals(after):
        return []
    b_vals = before.astype(object).to_numpy(copy=True)
    a_vals = after.astype(object).to_numpy(copy=True)
    b_vals[pd.isna(b_vals)] = _NA_SENTINEL
    a_vals[pd.isna(a_vals)] = _NA_SENTINEL
    try:
        candidates = np.flatnonzero(~(a_vals == b_vals).astype(bool))
    except (TypeError, ValueError):
        candidates = np.arange(len(a_vals))

    before_list = before.tolist()
    after_list = after.tolist()
    return [
        int(idx)
        for idx in candidates
        if not _values_equal(serialize_scalar(before_list[idx]), serialize_scalar(after_list[idx]))
    ]


def _match_columns(before_cols: list[str], after_cols: list[str]) -> dict[str, str]:
    """Map each surviving/renamed column in the result to its source column.

    Columns with the same name are matched directly. When the same number of columns lost and
    gained names (Rename, Clean Headers, Quick Clean), they are paired in order as renames
    instead of being reported as deleted + re-added.
    """
    before_set, after_set = set(before_cols), set(after_cols)
    mapping = {c: c for c in after_cols if c in before_set}
    gained = [c for c in after_cols if c not in before_set]
    lost = [c for c in before_cols if c not in after_set]
    if gained and len(gained) == len(lost):
        mapping.update(zip(gained, lost))
    return mapping


def build_preview_diff(
    before_df: pd.DataFrame,
    after_df: pd.DataFrame,
    *,
    operation: str,
    summary: str,
    requires_confirmation: bool,
    confirmation_message: str | None,
    page: int = 1,
    page_size: int = 100,
    position: str = "top",
    sort_by: str | None = None,
    sort_dir: str = "asc",
    search: str = "",
    column_filters: dict[str, list[str] | str] | None = None,
) -> PreviewDiffResponse:
    """Compute affected cell/row/column counts and visible changed-cell highlights."""
    rows_before, cols_before = before_df.shape
    rows_after, cols_after = after_df.shape
    rows_delta = int(rows_after - rows_before)
    cols_delta = int(cols_after - cols_before)

    preview_rows, total_rows, _filtered = query_dataframe_page(
        after_df,
        page=page,
        page_size=page_size,
        position=position,
        sort_by=sort_by if sort_by in after_df.columns else None,
        sort_dir=sort_dir,
        search=search,
        column_filters=column_filters,
    )
    visible_indices = {r["__row_index"] for r in preview_rows}

    before_cols = [str(c) for c in before_df.columns]
    after_cols = [str(c) for c in after_df.columns]
    col_map = _match_columns(before_cols, after_cols)
    added_cols = [c for c in after_cols if c not in col_map]
    removed_cols = [c for c in before_cols if c not in set(col_map.values())]
    renamed_cols = [(src, dst) for dst, src in col_map.items() if src != dst]

    cells_affected = 0
    affected_rows: set[int] = set()
    affected_cols: set[str] = {dst for _src, dst in renamed_cols} | set(added_cols) | set(removed_cols)
    changed_cells: list[ChangedCell] = []
    notes: list[str] = []

    for c in removed_cols:
        cells_affected += int(before_df[c].notna().sum())

    if rows_before == rows_after:
        for c in added_cols:
            new_vals = after_df[c]
            cells_affected += int(new_vals.notna().sum())
            affected_rows.update(np.flatnonzero(new_vals.notna().to_numpy()).tolist())
            for r in preview_rows:
                if r.get(c) is not None and len(changed_cells) < _MAX_CHANGED_CELLS:
                    changed_cells.append(ChangedCell(row_index=r["__row_index"], column=c, before=None, after=r.get(c)))

        b_lookup = before_df.columns
        a_lookup = after_df.columns
        for dst, src in col_map.items():
            before_series = before_df.iloc[:, before_cols.index(src)] if b_lookup.has_duplicates else before_df[src]
            after_series = after_df.iloc[:, after_cols.index(dst)] if a_lookup.has_duplicates else after_df[dst]
            changed = _changed_positions(before_series, after_series)
            if not changed:
                continue
            affected_cols.add(dst)
            cells_affected += len(changed)
            affected_rows.update(changed)
            if visible_indices and len(changed_cells) < _MAX_CHANGED_CELLS:
                b_list = before_series.tolist()
                a_list = after_series.tolist()
                for idx in changed:
                    if idx in visible_indices:
                        changed_cells.append(
                            ChangedCell(
                                row_index=idx,
                                column=dst,
                                before=serialize_scalar(b_list[idx]),
                                after=serialize_scalar(a_list[idx]),
                            )
                        )
                        if len(changed_cells) >= _MAX_CHANGED_CELLS:
                            break
        rows_affected = len(affected_rows)
    else:
        # Rows were removed, so row positions shift and individual cells cannot be matched reliably.
        removed_rows = abs(rows_delta)
        cells_affected += removed_rows * max(cols_before, 1)
        rows_affected = removed_rows
        verb = "removed" if rows_delta < 0 else "added"
        notes.append(
            f"{removed_rows:,} row(s) will be {verb}. Individual cell highlights are hidden because row positions change."
        )

    if renamed_cols:
        examples = ", ".join(f"'{src}' \u2192 '{dst}'" for src, dst in renamed_cols[:3])
        more = f" and {len(renamed_cols) - 3} more" if len(renamed_cols) > 3 else ""
        notes.append(f"{len(renamed_cols)} column header(s) renamed: {examples}{more}.")

    return PreviewDiffResponse(
        operation=operation,
        summary=summary,
        cells_affected=cells_affected,
        rows_affected=rows_affected,
        columns_affected=len(affected_cols),
        rows_delta=rows_delta,
        cols_delta=cols_delta,
        requires_confirmation=requires_confirmation,
        confirmation_message=confirmation_message,
        note=" ".join(notes) or None,
        changed_cells=changed_cells,
        preview_rows=preview_rows,
        preview_columns=build_column_schemas(after_df),
        total_rows=total_rows,
        page=page,
        page_size=page_size,
    )
