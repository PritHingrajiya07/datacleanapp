"""Preview and apply routes for all 17 data cleaning operations, plus Quick Clean for every sheet."""

from __future__ import annotations

import logging

from fastapi import APIRouter, HTTPException, Request

from app.models.schemas import (
    ApplyOperationResponse,
    OperationRequest,
    PreviewDiffResponse,
    QuickCleanSheetsRequest,
)
from app.routers.dependencies import build_dataset_meta, require_session
from app.services.cleaning_service import execute_operation
from app.services.diff_preview import build_preview_diff
from app.services.file_validator import FileValidationError, reload_excel_sheet
from app.services.session_store import session_store


logger = logging.getLogger("dataclean.operations")
router = APIRouter(prefix="/api/operations", tags=["operations"])


@router.post("/preview", response_model=PreviewDiffResponse)
def preview_operation(payload: OperationRequest, request: Request) -> PreviewDiffResponse:
    """Dry-run an operation and return changed-cell highlights + affected counts."""
    state = require_session(request)
    before_df = state.current_df

    try:
        executed = execute_operation(before_df, payload.operation, payload.columns, payload.params)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=400,
            detail=f"Could not preview '{payload.operation}': {exc}",
        ) from exc

    return build_preview_diff(
        before_df,
        executed.result.dataframe,
        operation=payload.operation,
        summary=executed.result.summary,
        requires_confirmation=executed.requires_confirmation,
        confirmation_message=executed.confirmation_message,
        page=payload.page,
        page_size=payload.page_size,
        position=payload.position,
        sort_by=payload.sort_by,
        sort_dir=payload.sort_dir,
        search=payload.search,
        column_filters=payload.column_filters,
    )


@router.post("/apply", response_model=ApplyOperationResponse)
def apply_operation(payload: OperationRequest, request: Request) -> ApplyOperationResponse:
    """Apply an operation onto the session DataFrame; leaves data unchanged on error."""
    state = require_session(request)

    try:
        executed = execute_operation(
            state.current_df,
            payload.operation,
            payload.columns,
            payload.params,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=400,
            detail=f"Operation '{payload.operation}' failed and your dataset was left unchanged: {exc}",
        ) from exc

    updated = session_store.commit_transformation(
        state.session_id,
        operation=executed.operation,
        label=executed.label,
        summary=executed.result.summary,
        new_df=executed.result.dataframe,
    )
    logger.info(
        "Session %s applied %s (%dx%d)",
        state.session_id[:8],
        executed.operation,
        updated.current_df.shape[0],
        updated.current_df.shape[1],
    )
    return ApplyOperationResponse(
        summary=executed.result.summary,
        dataset=build_dataset_meta(updated),
    )


@router.post("/quick-clean-all-sheets", response_model=ApplyOperationResponse)
def quick_clean_all_sheets(payload: QuickCleanSheetsRequest, request: Request) -> ApplyOperationResponse:
    """Run Quick Clean on every worksheet of an Excel workbook in one go.

    Each sheet gets its own undo step. A sheet that fails or is empty is left unchanged and
    reported; the other sheets are still cleaned.
    """
    state = require_session(request)
    if state.file_format != "excel" or len(state.sheets) < 2:
        raise HTTPException(status_code=400, detail="This file has only one sheet. Use Quick Clean All instead.")

    lines: list[str] = []
    cleaned = 0
    for sheet in state.sheets:
        if not session_store.has_sheet_loaded(state.session_id, sheet):
            try:
                loaded_df, _, _ = reload_excel_sheet(state.raw_file_path, sheet)
            except FileValidationError:
                lines.append(f"{sheet}: skipped (empty sheet)")
                continue
            session_store.ensure_sheet_state(state.session_id, sheet, loaded_df)

        before = state.sheet_states[sheet].current_df
        try:
            executed = execute_operation(before, "quick_clean_all", [], {"auto_fix": payload.auto_fix})
        except Exception as exc:  # one bad sheet must not stop the others
            lines.append(f"{sheet}: left unchanged ({exc})")
            continue

        after = executed.result.dataframe
        if list(after.columns) == list(before.columns) and after.equals(before):
            lines.append(f"{sheet}: already clean, nothing changed")
            continue
        session_store.commit_transformation(
            state.session_id,
            operation=executed.operation,
            label=executed.label,
            summary=executed.result.summary,
            new_df=after,
            sheet_key=sheet,
        )
        cleaned += 1
        lines.append(f"{sheet}: cleaned ({before.shape[0]:,} → {after.shape[0]:,} rows, {after.shape[1]} columns)")

    logger.info("Session %s quick-cleaned %d of %d sheets", state.session_id[:8], cleaned, len(state.sheets))
    heading = (
        f"Quick Clean finished on {cleaned} of {len(state.sheets)} sheets. "
        "To undo a sheet, open it and click Undo."
    )
    return ApplyOperationResponse(summary=" | ".join([heading, *lines]), dataset=build_dataset_meta(state))
