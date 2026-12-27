"""Session upload, sample loading, sheet switching, and deletion routes."""

from __future__ import annotations

import logging
import shutil

from fastapi import APIRouter, File, Form, HTTPException, Request, Response, UploadFile

from app.config import MAX_UPLOAD_BYTES, SAMPLE_DATASETS, SESSION_COOKIE_NAME
from app.models.schemas import DatasetMetaResponse, SampleLoadRequest, SheetSelectRequest
from app.routers.dependencies import build_dataset_meta, require_session, set_session_cookie
from app.services.file_validator import (
    FileValidationError,
    reload_excel_sheet,
    validate_and_load_upload,
)
from app.services.session_store import session_store


logger = logging.getLogger("dataclean.sessions")
router = APIRouter(prefix="/api/sessions", tags=["sessions"])


@router.post("/upload", response_model=DatasetMetaResponse)
async def upload_file(
    request: Request,
    response: Response,
    file: UploadFile = File(...),
    sheet_name: str | None = Form(default=None),
) -> DatasetMetaResponse:
    """Upload and validate an Excel (.xlsx, .xlsm, .xls, .xlsb) or CSV dataset into a fresh isolated session."""
    chunks: list[bytes] = []
    total_bytes = 0
    while True:
        chunk = await file.read(1024 * 1024)
        if not chunk:
            break
        total_bytes += len(chunk)
        if total_bytes > MAX_UPLOAD_BYTES:
            mb = MAX_UPLOAD_BYTES // (1024 * 1024)
            raise HTTPException(
                status_code=413,
                detail=f"File exceeds the maximum allowed size of {mb} MB.",
            )
        chunks.append(chunk)

    raw_bytes = b"".join(chunks)
    temp_dir = session_store.new_temp_dir()
    try:
        df, file_format, saved_path, active_sheet, sheets = validate_and_load_upload(
            raw_bytes,
            file.filename or "upload.csv",
            temp_dir,
            sheet_name=sheet_name,
        )
    except FileValidationError as exc:
        shutil.rmtree(temp_dir, ignore_errors=True)
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Unexpected error reading uploaded file '%s'", file.filename)
        shutil.rmtree(temp_dir, ignore_errors=True)
        raise HTTPException(
            status_code=400,
            detail="Unable to read the uploaded file. Please verify it is a valid Excel (.xlsx, .xlsm, .xls, .xlsb) or CSV (.csv) dataset.",
        ) from exc

    # Clean up any prior session owned by this client
    old_sid = request.cookies.get(SESSION_COOKIE_NAME)
    if old_sid:
        session_store.delete_session(old_sid)

    state = session_store.create_session(
        filename=saved_path.name,
        file_format=file_format,
        raw_file_path=saved_path,
        sheet_name=active_sheet,
        sheets=sheets,
        df=df,
        temp_dir=temp_dir,
    )
    set_session_cookie(response, state.session_id)
    logger.info(
        "Session %s created via upload (%s, %dx%d)",
        state.session_id[:8],
        state.file_format,
        df.shape[0],
        df.shape[1],
    )
    return build_dataset_meta(state)


@router.post("/sample", response_model=DatasetMetaResponse)
def load_sample_dataset(
    payload: SampleLoadRequest,
    request: Request,
    response: Response,
) -> DatasetMetaResponse:
    """Load one of the built-in sample datasets into a fresh isolated session."""
    sample_path = SAMPLE_DATASETS.get(payload.sample_key)
    if sample_path is None or not sample_path.exists():
        raise HTTPException(status_code=404, detail="Sample dataset is not available on the server.")

    raw_bytes = sample_path.read_bytes()
    temp_dir = session_store.new_temp_dir()
    try:
        df, file_format, saved_path, active_sheet, sheets = validate_and_load_upload(
            raw_bytes,
            sample_path.name,
            temp_dir,
        )
    except FileValidationError as exc:
        shutil.rmtree(temp_dir, ignore_errors=True)
        raise HTTPException(status_code=500, detail=f"The demo dataset could not be loaded: {exc}") from exc

    old_sid = request.cookies.get(SESSION_COOKIE_NAME)
    if old_sid:
        session_store.delete_session(old_sid)

    state = session_store.create_session(
        filename=saved_path.name,
        file_format=file_format,
        raw_file_path=saved_path,
        sheet_name=active_sheet,
        sheets=sheets,
        df=df,
        temp_dir=temp_dir,
    )
    set_session_cookie(response, state.session_id)
    logger.info("Session %s created from sample '%s'", state.session_id[:8], payload.sample_key)
    return build_dataset_meta(state)


@router.post("/current/sheet", response_model=DatasetMetaResponse)
def switch_excel_sheet(payload: SheetSelectRequest, request: Request) -> DatasetMetaResponse:
    """Switch active worksheet for a multi-sheet Excel upload, keeping each sheet's cleaned state."""
    state = require_session(request)
    if state.file_format != "excel":
        raise HTTPException(status_code=400, detail="Sheet selection is only available for Excel files.")

    if payload.sheet_name not in state.sheets:
        raise HTTPException(status_code=400, detail=f"Worksheet '{payload.sheet_name}' was not found in the workbook.")

    if session_store.has_sheet_loaded(state.session_id, payload.sheet_name):
        updated = session_store.switch_sheet(state.session_id, payload.sheet_name)
    else:
        try:
            df, active_sheet, _sheets = reload_excel_sheet(state.raw_file_path, payload.sheet_name)
        except FileValidationError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        updated = session_store.switch_sheet(state.session_id, active_sheet, df)

    logger.info(
        "Session %s switched sheet to '%s' (%dx%d)",
        state.session_id[:8],
        updated.sheet_name,
        updated.current_df.shape[0],
        updated.current_df.shape[1],
    )
    return build_dataset_meta(updated)


@router.delete("/current")
def delete_current_session(request: Request, response: Response) -> dict[str, str]:
    """Immediately delete the user's temporary uploaded files and session state."""
    sid = request.cookies.get(SESSION_COOKIE_NAME)
    session_store.delete_session(sid)
    response.delete_cookie(key=SESSION_COOKIE_NAME, path="/")
    return {"message": "All your uploaded data and temporary files have been permanently deleted."}


@router.post("/current/close")
def close_current_session(request: Request) -> dict[str, str]:
    """Beacon sent when the tab closes or reloads.

    The data is deleted after a short grace period unless the page comes back, so a page
    refresh never loses the user's work while closing the site still wipes everything.
    """
    session_store.request_close(request.cookies.get(SESSION_COOKIE_NAME))
    return {"message": "Session will be deleted unless the page reconnects."}
