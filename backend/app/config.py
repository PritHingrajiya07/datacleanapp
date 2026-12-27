"""Application configuration and constants."""

from __future__ import annotations

import os
import tempfile
from pathlib import Path


# Website/ root folder. The data_cleaner package now lives inside Website/backend/,
# so the app is fully self-contained and needs nothing outside this folder.
WEBSITE_ROOT = Path(__file__).resolve().parents[2]

MAX_UPLOAD_MB = int(os.getenv("MAX_UPLOAD_MB", "25"))
MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024
MAX_ROWS = int(os.getenv("MAX_ROWS", "250000"))
MAX_COLS = int(os.getenv("MAX_COLS", "500"))
MAX_UNDO_STEPS = int(os.getenv("MAX_UNDO_STEPS", "25"))
SESSION_TTL_SECONDS = int(os.getenv("SESSION_TTL_SECONDS", "3600"))
CLEANUP_INTERVAL_SECONDS = int(os.getenv("CLEANUP_INTERVAL_SECONDS", "60"))
# When the tab closes, data is deleted after this grace period unless the page comes back
# (a page refresh reconnects within a second or two, so refreshing never loses work).
CLOSE_GRACE_SECONDS = int(os.getenv("CLOSE_GRACE_SECONDS", "30"))
SESSION_COOKIE_NAME = "dataclean_session"

SESSION_BASE_DIR = Path(
    os.getenv("DATACLEAN_TMP_DIR", str(Path(tempfile.gettempdir()) / "dataclean_studio_sessions"))
)
SESSION_BASE_DIR.mkdir(parents=True, exist_ok=True)

ALLOWED_ORIGINS = [
    origin.strip()
    for origin in os.getenv(
        "ALLOWED_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173",
    ).split(",")
    if origin.strip()
]

DEMO_DATA_PATH = WEBSITE_ROOT / "demo_data.xlsx"

SAMPLE_DATASETS: dict[str, Path] = {
    "demo_data": DEMO_DATA_PATH,
}
