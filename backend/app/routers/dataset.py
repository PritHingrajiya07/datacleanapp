"""Dataset metadata, server-side pagination, dataset info, undo/redo, and reset routes."""

from __future__ import annotations

import json
import math
from typing import Literal

import pandas as pd
from fastapi import APIRouter, HTTPException, Query, Request

from app.models.schemas import (
    ColumnInfoDetail,
    ColumnValueOption,
    ColumnValuesResponse,
    DatasetInfoResponse,
    DatasetMetaResponse,
    RowsPageResponse,
)
from app.routers.dependencies import build_dataset_meta, require_session
from app.services.diff_preview import query_dataframe_page, serialize_scalar
from app.services.session_store import build_column_schemas, session_store


router = APIRouter(prefix="/api/dataset", tags=["dataset"])


@router.get("", response_model=DatasetMetaResponse)
def get_dataset_meta(request: Request) -> DatasetMetaResponse:
    """Return current dataset metadata, schema, and undo/redo counts."""
    state = require_session(request)
    return build_dataset_meta(state)


@router.get("/rows", response_model=RowsPageResponse)
def get_dataset_rows(
    request: Request,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=100, ge=1, le=500),
    position: Literal["top", "bottom"] = Query(default="top"),
    sort_by: str | None = Query(default=None),
    sort_dir: Literal["asc", "desc"] = Query(default="asc"),
    search: str = Query(default=""),
    column_filters: str = Query(default=""),
) -> RowsPageResponse:
    """Return a sorted, searched, top/bottom or server-paginated slice of the active dataset."""
    state = require_session(request)
    df = state.current_df

    if sort_by and sort_by not in df.columns:
        raise HTTPException(status_code=400, detail=f"Sort column '{sort_by}' does not exist.")

    parsed_filters: dict[str, list[str] | str] = {}
    if column_filters.strip():
        try:
            raw_obj = json.loads(column_filters)
            if isinstance(raw_obj, dict):
                for k, v in raw_obj.items():
                    if isinstance(v, list) and v:
                        parsed_filters[str(k)] = [str(item) for item in v]
                    elif isinstance(v, str) and v.strip():
                        parsed_filters[str(k)] = v
        except json.JSONDecodeError as exc:
            raise HTTPException(status_code=400, detail="Invalid column_filters parameter.") from exc

    rows, total_rows, filtered_rows = query_dataframe_page(
        df,
        page=page,
        page_size=page_size,
        position=position,
        sort_by=sort_by,
        sort_dir=sort_dir,
        search=search,
        column_filters=parsed_filters,
    )
    total_pages = max(1, math.ceil(filtered_rows / page_size)) if filtered_rows > 0 else 1

    return RowsPageResponse(
        rows=rows,
        total_rows=total_rows,
        filtered_rows=filtered_rows,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
        columns=build_column_schemas(df),
    )


@router.get("/column-values", response_model=ColumnValuesResponse)
def get_column_distinct_values(
    request: Request,
    column: str = Query(...),
    search: str = Query(default=""),
    limit: int = Query(default=250, ge=1, le=1000),
) -> ColumnValuesResponse:
    """Return distinct cell values and counts for a column (for the header Filter dropdown)."""
    state = require_session(request)
    df = state.current_df
    if column not in df.columns:
        raise HTTPException(status_code=400, detail=f"Column '{column}' does not exist.")

    counts = df[column].value_counts(dropna=False)
    total_unique = int(len(counts))
    q = search.strip().lower()

    options: list[ColumnValueOption] = []
    missing_count = 0
    for raw_val, cnt in counts.items():
        if pd.isna(raw_val):
            missing_count += int(cnt)
            continue
        ser = serialize_scalar(raw_val)
        if ser is None or ser == "":
            missing_count += int(cnt)
            continue
        text = str(ser)
        if q and q not in text.lower():
            continue
        options.append(
            ColumnValueOption(value=text, label=text, count=int(cnt), is_missing=False)
        )

    if missing_count > 0 and (not q or "missing" in q):
        options.insert(
            0,
            ColumnValueOption(
                value="__MISSING__",
                label="<missing>",
                count=missing_count,
                is_missing=True,
            ),
        )

    truncated = len(options) > limit
    return ColumnValuesResponse(
        column=column,
        total_unique=total_unique,
        truncated=truncated,
        values=options[:limit],
    )


@router.get("/info", response_model=DatasetInfoResponse)
def get_dataset_info(request: Request) -> DatasetInfoResponse:
    """Return column dtypes, missing counts/percentages, unique counts, and sample rows."""
    state = require_session(request)
    df = state.current_df
    schemas = build_column_schemas(df)
    details: list[ColumnInfoDetail] = []
    total_missing = 0

    for s in schemas:
        total_missing += s.missing
        unique_cnt = int(df[s.name].nunique(dropna=True))
        details.append(ColumnInfoDetail(**s.model_dump(), unique_count=unique_cnt))

    sample_rows = []
    for idx, row in enumerate(df.head(5).itertuples(index=False, name=None)):
        rec = {"__row_index": idx}
        for col_idx, col_name in enumerate(df.columns):
            rec[str(col_name)] = serialize_scalar(row[col_idx])
        sample_rows.append(rec)

    return DatasetInfoResponse(
        row_count=int(df.shape[0]),
        col_count=int(df.shape[1]),
        total_missing=total_missing,
        columns=details,
        sample_rows=sample_rows,
    )


@router.post("/undo", response_model=DatasetMetaResponse)
def undo_step(request: Request) -> DatasetMetaResponse:
    """Revert the most recent cleaning operation (up to 25 steps)."""
    state = require_session(request)
    try:
        updated = session_store.undo(state.session_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return build_dataset_meta(updated)


@router.post("/redo", response_model=DatasetMetaResponse)
def redo_step(request: Request) -> DatasetMetaResponse:
    """Re-apply a previously undone cleaning operation."""
    state = require_session(request)
    try:
        updated = session_store.redo(state.session_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return build_dataset_meta(updated)


@router.post("/reset", response_model=DatasetMetaResponse)
def reset_dataset(request: Request) -> DatasetMetaResponse:
    """Restore dataset to its original uploaded state."""
    state = require_session(request)
    updated = session_store.reset_to_original(state.session_id)
    return build_dataset_meta(updated)
