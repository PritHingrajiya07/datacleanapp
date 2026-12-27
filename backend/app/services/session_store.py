"""Thread-safe isolated session store with per-sheet state, 25-step undo/redo, and 1-hour TTL cleanup."""

from __future__ import annotations

import datetime as dt
import secrets
import shutil
import threading
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Literal

import pandas as pd

from app.config import CLOSE_GRACE_SECONDS, MAX_UNDO_STEPS, SESSION_BASE_DIR, SESSION_TTL_SECONDS
from app.models.schemas import ColumnSchema, HistoryEntry


@dataclass
class SheetState:
    name: str
    original_df: pd.DataFrame
    current_df: pd.DataFrame
    undo_stack: list[tuple[pd.DataFrame, list[HistoryEntry]]] = field(default_factory=list)
    redo_stack: list[tuple[pd.DataFrame, list[HistoryEntry]]] = field(default_factory=list)
    history: list[HistoryEntry] = field(default_factory=list)


@dataclass
class SessionState:
    session_id: str
    temp_dir: Path
    filename: str
    file_format: Literal["excel", "csv"]
    raw_file_path: Path
    sheet_name: str | None
    sheets: list[str]
    sheet_states: dict[str, SheetState] = field(default_factory=dict)
    created_at: float = field(default_factory=time.time)
    last_accessed: float = field(default_factory=time.time)
    close_requested_at: float | None = None

    @property
    def active_key(self) -> str:
        return self.sheet_name if self.sheet_name is not None else "__csv__"

    @property
    def active_sheet_state(self) -> SheetState:
        return self.sheet_states[self.active_key]

    @property
    def original_df(self) -> pd.DataFrame:
        return self.active_sheet_state.original_df

    @property
    def current_df(self) -> pd.DataFrame:
        return self.active_sheet_state.current_df

    @property
    def undo_stack(self) -> list[tuple[pd.DataFrame, list[HistoryEntry]]]:
        return self.active_sheet_state.undo_stack

    @property
    def redo_stack(self) -> list[tuple[pd.DataFrame, list[HistoryEntry]]]:
        return self.active_sheet_state.redo_stack

    @property
    def history(self) -> list[HistoryEntry]:
        return self.active_sheet_state.history

    def touch(self) -> None:
        self.last_accessed = time.time()


def infer_column_kind(series: pd.Series) -> Literal["text", "number", "date", "boolean", "unknown"]:
    """Classify pandas Series dtype into a simple UI kind badge."""
    if pd.api.types.is_bool_dtype(series):
        return "boolean"
    if pd.api.types.is_datetime64_any_dtype(series):
        return "date"
    if pd.api.types.is_numeric_dtype(series):
        return "number"
    if pd.api.types.is_string_dtype(series) or series.dtype == object:
        return "text"
    return "unknown"


def build_column_schemas(df: pd.DataFrame) -> list[ColumnSchema]:
    """Compute dtype, kind, non-null, and missing stats for each column."""
    total = max(len(df), 1)
    schemas: list[ColumnSchema] = []
    for col in df.columns:
        series = df[col]
        missing = int(series.isna().sum())
        non_null = int(len(df) - missing)
        schemas.append(
            ColumnSchema(
                name=str(col),
                dtype=str(series.dtype),
                kind=infer_column_kind(series),
                non_null=non_null,
                missing=missing,
                missing_pct=round((missing / total) * 100.0, 2) if len(df) > 0 else 0.0,
            )
        )
    return schemas


class SessionStore:
    """In-memory + isolated temp-directory session registry."""

    def __init__(self, base_dir: Path = SESSION_BASE_DIR) -> None:
        self._base_dir = base_dir
        self._base_dir.mkdir(parents=True, exist_ok=True)
        self._sessions: dict[str, SessionState] = {}
        self._lock = threading.RLock()

    def create_session(
        self,
        *,
        filename: str,
        file_format: Literal["excel", "csv"],
        raw_file_path: Path,
        sheet_name: str | None,
        sheets: list[str],
        df: pd.DataFrame,
        temp_dir: Path,
    ) -> SessionState:
        with self._lock:
            session_id = secrets.token_urlsafe(32)
            key = sheet_name if sheet_name is not None else "__csv__"
            initial_sheet = SheetState(
                name=key,
                original_df=df.copy(deep=True),
                current_df=df.copy(deep=True),
            )
            state = SessionState(
                session_id=session_id,
                temp_dir=temp_dir,
                filename=filename,
                file_format=file_format,
                raw_file_path=raw_file_path,
                sheet_name=sheet_name,
                sheets=sheets,
                sheet_states={key: initial_sheet},
            )
            self._sessions[session_id] = state
            return state

    def new_temp_dir(self) -> Path:
        folder = self._base_dir / secrets.token_hex(16)
        folder.mkdir(parents=True, exist_ok=True)
        return folder

    def get_session(self, session_id: str | None) -> SessionState | None:
        if not session_id:
            return None
        with self._lock:
            state = self._sessions.get(session_id)
            if state is None:
                return None
            now = time.time()
            if self._is_expired(state, now):
                self._remove_locked(session_id)
                return None
            # Any request from the page within the grace period (e.g. after a refresh) keeps the data.
            state.close_requested_at = None
            state.touch()
            return state

    def commit_transformation(
        self,
        session_id: str,
        *,
        operation: str,
        label: str,
        summary: str,
        new_df: pd.DataFrame,
        sheet_key: str | None = None,
    ) -> SessionState:
        """Save a cleaning step (with undo) on the open sheet, or on sheet_key if given."""
        with self._lock:
            state = self._sessions[session_id]
            active = state.sheet_states[sheet_key] if sheet_key is not None else state.active_sheet_state
            prev_df = active.current_df
            prev_history = list(active.history)

            active.undo_stack.append((prev_df.copy(deep=True), prev_history))
            if len(active.undo_stack) > MAX_UNDO_STEPS:
                active.undo_stack.pop(0)
            active.redo_stack.clear()

            entry = HistoryEntry(
                step_index=len(active.history) + 1,
                operation=operation,
                label=label,
                summary=summary,
                rows_before=int(prev_df.shape[0]),
                rows_after=int(new_df.shape[0]),
                cols_before=int(prev_df.shape[1]),
                cols_after=int(new_df.shape[1]),
                timestamp=dt.datetime.now(dt.timezone.utc).isoformat(),
            )
            active.history.append(entry)
            active.current_df = new_df.copy(deep=True)
            state.touch()
            return state

    def undo(self, session_id: str) -> SessionState:
        with self._lock:
            state = self._sessions[session_id]
            active = state.active_sheet_state
            if not active.undo_stack:
                raise ValueError("Nothing left to undo.")
            active.redo_stack.append((active.current_df.copy(deep=True), list(active.history)))
            if len(active.redo_stack) > MAX_UNDO_STEPS:
                active.redo_stack.pop(0)
            prev_df, prev_history = active.undo_stack.pop()
            active.current_df = prev_df
            active.history = prev_history
            state.touch()
            return state

    def redo(self, session_id: str) -> SessionState:
        with self._lock:
            state = self._sessions[session_id]
            active = state.active_sheet_state
            if not active.redo_stack:
                raise ValueError("Nothing left to redo.")
            active.undo_stack.append((active.current_df.copy(deep=True), list(active.history)))
            if len(active.undo_stack) > MAX_UNDO_STEPS:
                active.undo_stack.pop(0)
            next_df, next_history = active.redo_stack.pop()
            active.current_df = next_df
            active.history = next_history
            state.touch()
            return state

    def reset_to_original(self, session_id: str) -> SessionState:
        with self._lock:
            state = self._sessions[session_id]
            active = state.active_sheet_state
            if not active.history:
                return state
            active.undo_stack.append((active.current_df.copy(deep=True), list(active.history)))
            if len(active.undo_stack) > MAX_UNDO_STEPS:
                active.undo_stack.pop(0)
            active.redo_stack.clear()
            active.current_df = active.original_df.copy(deep=True)
            active.history = []
            state.touch()
            return state

    def has_sheet_loaded(self, session_id: str, sheet_name: str) -> bool:
        with self._lock:
            state = self._sessions[session_id]
            return sheet_name in state.sheet_states

    def switch_sheet(
        self,
        session_id: str,
        sheet_name: str,
        new_df: pd.DataFrame | None = None,
    ) -> SessionState:
        """Switch active sheet, preserving previously cleaned sheet state if already loaded."""
        with self._lock:
            state = self._sessions[session_id]
            if sheet_name not in state.sheet_states:
                if new_df is None:
                    raise ValueError(f"Worksheet '{sheet_name}' has not been loaded.")
                state.sheet_states[sheet_name] = SheetState(
                    name=sheet_name,
                    original_df=new_df.copy(deep=True),
                    current_df=new_df.copy(deep=True),
                )
            state.sheet_name = sheet_name
            state.touch()
            return state

    def ensure_sheet_state(self, session_id: str, sheet_name: str, df: pd.DataFrame) -> None:
        """Cache an unvisited sheet without changing the active sheet."""
        with self._lock:
            state = self._sessions[session_id]
            if sheet_name not in state.sheet_states:
                state.sheet_states[sheet_name] = SheetState(
                    name=sheet_name,
                    original_df=df.copy(deep=True),
                    current_df=df.copy(deep=True),
                )

    def request_close(self, session_id: str | None) -> None:
        """Mark a session for deletion when its tab closes; it is removed after the grace period."""
        if not session_id:
            return
        with self._lock:
            state = self._sessions.get(session_id)
            if state is not None:
                state.close_requested_at = time.time()

    def delete_session(self, session_id: str | None) -> bool:
        if not session_id:
            return False
        with self._lock:
            return self._remove_locked(session_id)

    def cleanup_expired(self, max_age_seconds: int = SESSION_TTL_SECONDS) -> int:
        with self._lock:
            now = time.time()
            expired = [
                sid
                for sid, s in self._sessions.items()
                if self._is_expired(s, now, max_age_seconds)
            ]
            for sid in expired:
                self._remove_locked(sid)
            return len(expired)

    @staticmethod
    def _is_expired(state: SessionState, now: float, max_age_seconds: int = SESSION_TTL_SECONDS) -> bool:
        if now - state.last_accessed > max_age_seconds:
            return True
        return state.close_requested_at is not None and now - state.close_requested_at > CLOSE_GRACE_SECONDS

    def _remove_locked(self, session_id: str) -> bool:
        state = self._sessions.pop(session_id, None)
        if state is None:
            return False
        shutil.rmtree(state.temp_dir, ignore_errors=True)
        return True


session_store = SessionStore()
