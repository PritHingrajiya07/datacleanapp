"""Export summary and secure file download routes (.xlsx with all sheets, .csv, or .zip bundle)."""

from __future__ import annotations

import logging
import shutil
from pathlib import Path

import pandas as pd
from fastapi import APIRouter, BackgroundTasks, HTTPException, Query, Request
from fastapi.responses import FileResponse

from app.config import SESSION_COOKIE_NAME
from app.models.schemas import ExportSummaryResponse
from app.routers.dependencies import require_session
from app.services.export_service import ExportFormat, write_export_artifact
from app.services.file_validator import FileValidationError, reload_excel_sheet
from app.services.session_store import SessionState, session_store


logger = logging.getLogger("dataclean.export")
router = APIRouter(prefix="/api/export", tags=["export"])


def _cleanup_after_download(artifact_path: Path, session_id: str | None, delete_session: bool) -> None:
    """Remove temporary export artifact and optionally wipe the session immediately after download."""
    artifact_path.unlink(missing_ok=True)
    if delete_session and session_id:
        session_store.delete_session(session_id)


def _collect_all_sheets_for_export(state: SessionState) -> dict[str, pd.DataFrame] | None:
    """For Excel workbooks, return ordered {sheet_name: current_df} for every sheet."""
    if state.file_format != "excel" or not state.sheets:
        return None

    result: dict[str, pd.DataFrame] = {}
    for s_name in state.sheets:
        if session_store.has_sheet_loaded(state.session_id, s_name):
            result[s_name] = state.sheet_states[s_name].current_df
            continue
        try:
            loaded_df, _, _ = reload_excel_sheet(state.raw_file_path, s_name)
        except FileValidationError:
            # Empty or header-less sheets are exported as empty sheets instead of failing the download.
            result[s_name] = pd.DataFrame()
            continue
        session_store.ensure_sheet_state(state.session_id, s_name, loaded_df)
        result[s_name] = loaded_df
    return result


@router.get("/summary", response_model=ExportSummaryResponse)
def get_export_summary(request: Request) -> ExportSummaryResponse:
    """Return before/after counts, applied steps, and output filenames before download."""
    state = require_session(request)
    stem = Path(state.filename).stem

    # Collect all applied history steps across all sheets in the workbook (or active CSV)
    all_steps = []
    if state.file_format == "excel":
        for s_name in state.sheets:
            if s_name in state.sheet_states:
                for h in state.sheet_states[s_name].history:
                    if len(state.sheets) > 1:
                        all_steps.append(
                            h.model_copy(update={"label": f"[{s_name}] {h.label}"})
                        )
                    else:
                        all_steps.append(h)
    else:
        all_steps = list(state.history)

    return ExportSummaryResponse(
        original_filename=state.filename,
        xlsx_filename=f"{stem}_cleaned.xlsx",
        csv_filename=f"{stem}_cleaned.csv",
        original_rows=int(state.original_df.shape[0]),
        original_cols=int(state.original_df.shape[1]),
        final_rows=int(state.current_df.shape[0]),
        final_cols=int(state.current_df.shape[1]),
        sheet_count=len(state.sheets) if state.file_format == "excel" and state.sheets else 1,
        sheet_names=state.sheets if state.file_format == "excel" else [],
        steps_applied=all_steps,
    )


@router.get("/download")
def download_cleaned_dataset(
    request: Request,
    background_tasks: BackgroundTasks,
    format: ExportFormat = Query(default="xlsx"),
    delete_session: bool = Query(default=False),
) -> FileResponse:
    """Generate and stream cleaned .xlsx (preserving all Excel sheets), .csv, or both (.zip)."""
    state = require_session(request)
    export_dir = state.temp_dir / "exports"

    try:
        sheets_to_export = _collect_all_sheets_for_export(state) if format in ("xlsx", "both") else None
        artifact_path, download_name, media_type = write_export_artifact(
            state.current_df,
            original_filename=state.filename,
            export_dir=export_dir,
            fmt=format,
            sheets_to_export=sheets_to_export,
        )
    except Exception as exc:
        shutil.rmtree(export_dir, ignore_errors=True)
        raise HTTPException(
            status_code=500,
            detail="Failed to generate the cleaned export file. Please try again.",
        ) from exc

    logger.info(
        "Session %s exported %s (%dx%d, sheets=%d, delete_session=%s)",
        state.session_id[:8],
        format,
        state.current_df.shape[0],
        state.current_df.shape[1],
        len(sheets_to_export) if sheets_to_export else 1,
        delete_session,
    )

    background_tasks.add_task(
        _cleanup_after_download,
        artifact_path,
        state.session_id,
        delete_session,
    )

    resp = FileResponse(
        path=artifact_path,
        filename=download_name,
        media_type=media_type,
        background=background_tasks,
    )
    if delete_session:
        resp.delete_cookie(key=SESSION_COOKIE_NAME, path="/")
    return resp
