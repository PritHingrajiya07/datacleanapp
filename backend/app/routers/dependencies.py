"""Shared router dependencies and response builders."""

from __future__ import annotations

from fastapi import HTTPException, Request, Response

from app.config import SESSION_COOKIE_NAME, SESSION_TTL_SECONDS
from app.models.schemas import DatasetMetaResponse
from app.services.session_store import SessionState, build_column_schemas, session_store


def require_session(request: Request) -> SessionState:
    """Resolve the caller's isolated session from cookie or raise plain-language 404."""
    session_id = request.cookies.get(SESSION_COOKIE_NAME)
    state = session_store.get_session(session_id)
    if state is None:
        raise HTTPException(
            status_code=404,
            detail="No active dataset session found or your session expired after inactivity. Please upload a file or load sample data.",
        )
    return state


def set_session_cookie(response: Response, session_id: str) -> None:
    """Attach isolated HttpOnly session cookie to response."""
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=session_id,
        max_age=SESSION_TTL_SECONDS,
        httponly=True,
        samesite="lax",
        path="/",
    )


def build_dataset_meta(state: SessionState) -> DatasetMetaResponse:
    """Build DatasetMetaResponse from SessionState."""
    df = state.current_df
    return DatasetMetaResponse(
        session_id=state.session_id,
        filename=state.filename,
        file_format=state.file_format,
        sheet_name=state.sheet_name,
        sheets=state.sheets,
        row_count=int(df.shape[0]),
        col_count=int(df.shape[1]),
        original_row_count=int(state.original_df.shape[0]),
        original_col_count=int(state.original_df.shape[1]),
        columns=build_column_schemas(df),
        can_undo=len(state.undo_stack) > 0,
        can_redo=len(state.redo_stack) > 0,
        undo_count=len(state.undo_stack),
        redo_count=len(state.redo_stack),
        history=state.history,
    )
