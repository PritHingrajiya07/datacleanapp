"""End-to-end API workflow tests: upload -> clean -> preview -> download -> delete."""

from __future__ import annotations

import io
import zipfile

import pandas as pd
from fastapi.testclient import TestClient

from app.config import DEMO_DATA_PATH
from app.main import app


def test_e2e_excel_upload_clean_and_download_both() -> None:
    xlsx_path = DEMO_DATA_PATH
    assert xlsx_path.exists()
    source_df = pd.read_excel(xlsx_path, engine="openpyxl")
    expected_rows = len(source_df)
    # Read the expected first-row values from the demo file so the test still holds if the file is replaced.
    expected_first_date = pd.Timestamp(source_df["Order Date"].iloc[0]).strftime("%Y-%m-%d")
    expected_first_price = f"${float(source_df['Unit Price'].iloc[0]):,.2f}"

    with TestClient(app) as client:
        # 1. Upload Excel file
        up = client.post(
            "/api/sessions/upload",
            files={
                "file": (
                    "uncleaned_orders.xlsx",
                    xlsx_path.read_bytes(),
                    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                )
            },
        )
        assert up.status_code == 200
        meta = up.json()
        assert meta["filename"] == "uncleaned_orders.xlsx"
        assert meta["row_count"] == expected_rows

        # 2. Trim whitespace across all columns
        r1 = client.post(
            "/api/operations/apply",
            json={"operation": "trim_whitespace", "columns": [c["name"] for c in meta["columns"]], "params": {}},
        )
        assert r1.status_code == 200

        # 3. Standardize Order Date to YYYY-MM-DD
        r2 = client.post(
            "/api/operations/apply",
            json={"operation": "standardize_dates", "columns": ["Order Date"], "params": {"date_format": "YYYY-MM-DD"}},
        )
        assert r2.status_code == 200

        # 4. Format Unit Price as $
        r3 = client.post(
            "/api/operations/apply",
            json={"operation": "format_currency", "columns": ["Unit Price"], "params": {"currency": "$"}},
        )
        assert r3.status_code == 200

        # 5. Check export summary before download
        summary = client.get("/api/export/summary")
        assert summary.status_code == 200
        s_json = summary.json()
        assert s_json["xlsx_filename"] == "uncleaned_orders_cleaned.xlsx"
        assert s_json["csv_filename"] == "uncleaned_orders_cleaned.csv"
        assert len(s_json["steps_applied"]) == 3

        # 6. Download both (.zip) and delete session immediately
        dl = client.get("/api/export/download?format=both&delete_session=true")
        assert dl.status_code == 200
        assert dl.headers["content-type"] == "application/zip"

        with zipfile.ZipFile(io.BytesIO(dl.content)) as zf:
            names = set(zf.namelist())
            assert names == {"uncleaned_orders_cleaned.xlsx", "uncleaned_orders_cleaned.csv"}
            csv_df = pd.read_csv(io.BytesIO(zf.read("uncleaned_orders_cleaned.csv")))
            assert len(csv_df) == expected_rows
            assert csv_df["Order Date"].iloc[0] == expected_first_date
            assert csv_df["Unit Price"].iloc[0] == expected_first_price

        # Session was deleted after download
        after = client.get("/api/dataset")
        assert after.status_code == 404
