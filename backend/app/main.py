"""FastAPI application entrypoint for DataClean Studio."""

from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from app.config import (
    ALLOWED_ORIGINS,
    CLEANUP_INTERVAL_SECONDS,
    MAX_ROWS,
    MAX_UNDO_STEPS,
    MAX_UPLOAD_MB,
    WEBSITE_ROOT,
)
from app.routers import analytics, dataset, export, operations, sessions
from app.services.session_store import session_store


logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("dataclean.app")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Run periodic expired-session cleanup while the server is active."""
    stop_event = asyncio.Event()

    async def _reaper_loop() -> None:
        while not stop_event.is_set():
            try:
                removed = session_store.cleanup_expired()
                if removed:
                    logger.info("Cleaned up %d expired session(s).", removed)
            except Exception:
                logger.exception("Error during session cleanup sweep.")
            try:
                await asyncio.wait_for(stop_event.wait(), timeout=CLEANUP_INTERVAL_SECONDS)
            except asyncio.TimeoutError:
                continue

    task = asyncio.create_task(_reaper_loop())
    try:
        yield
    finally:
        stop_event.set()
        await task


app = FastAPI(
    title="DataClean Studio API",
    version="1.0.0",
    description="Interactive Excel & CSV data cleaning API powered by pandas and openpyxl.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)


@app.exception_handler(Exception)
async def global_exception_handler(_request: Request, _exc: Exception) -> JSONResponse:
    """Return plain-language JSON errors and never leak raw Python tracebacks."""
    logger.error("Unhandled server error: %s", type(_exc).__name__)
    return JSONResponse(
        status_code=500,
        content={"detail": "An unexpected error occurred while processing your request."},
    )


@app.get("/api/health")
def health_check() -> dict[str, object]:
    """Return API status and configured limits."""
    return {
        "status": "ok",
        "max_upload_mb": MAX_UPLOAD_MB,
        "max_rows": MAX_ROWS,
        "max_undo_steps": MAX_UNDO_STEPS,
    }


app.include_router(sessions.router)
app.include_router(dataset.router)
app.include_router(operations.router)
app.include_router(export.router)
app.include_router(analytics.router)

# Serve built React frontend in production if Website/frontend/dist exists
_FRONTEND_DIST = (WEBSITE_ROOT / "frontend" / "dist").resolve()
if _FRONTEND_DIST.is_dir():
    _assets_dir = _FRONTEND_DIST / "assets"
    if _assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=_assets_dir), name="assets")

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str):
        if full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="API endpoint not found.")
        if full_path:
            # Resolve and confine to dist/ so encoded "../" or "..\" cannot read files elsewhere on disk.
            candidate = (_FRONTEND_DIST / full_path).resolve()
            if candidate.is_relative_to(_FRONTEND_DIST) and candidate.is_file():
                return FileResponse(candidate)
        return FileResponse(_FRONTEND_DIST / "index.html")
