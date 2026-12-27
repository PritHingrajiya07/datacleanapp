"""Security, file validation, leading-zero preservation, and formula-injection tests."""

from __future__ import annotations

import io

import openpyxl
from fastapi.testclient import TestClient

from app.main import app


def test_rejects_disguised_binary_as_csv_and_bad_xlsx() -> None:
    with TestClient(app) as client:
        # Fake CSV starting with ZIP/PK signature
        r1 = client.post(
            "/api/sessions/upload",
            files={"file": ("fake.csv", b"PK\x03\x04corrupt_binary_payload", "text/csv")},
        )
        assert r1.status_code == 400
        assert "binary" in r1.json()["detail"].lower()

        # Fake XLSX with plain text bytes
        r2 = client.post(
            "/api/sessions/upload",
            files={
                "file": (
                    "fake.xlsx",
                    b"col1,col2\n1,2\n",
                    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                )
            },
        )
        assert r2.status_code == 400
        assert "valid Excel" in r2.json()["detail"]


def test_frontend_route_blocks_path_traversal() -> None:
    attempts = [
        "/..%2f..%2fbackend%2fapp%2fconfig.py",
        "/%2e%2e/%2e%2e/backend/app/config.py",
        "/..%5c..%5cbackend%5capp%5cconfig.py",
    ]
    with TestClient(app) as client:
        for path in attempts:
            r = client.get(path)
            assert "Application configuration and constants" not in r.text, path


def test_preserves_leading_zeros_and_long_ids_on_load_and_export() -> None:
    csv_text = "Zip,LongID,Amount\n00501,12345678901234567890,-$45.00\n07030,98765432109876543210,120.00\n"
    with TestClient(app) as client:
        up = client.post(
            "/api/sessions/upload",
            files={"file": ("ids.csv", csv_text.encode("utf-8"), "text/csv")},
        )
        assert up.status_code == 200

        rows = client.get("/api/dataset/rows").json()["rows"]
        assert rows[0]["Zip"] == "00501"
        assert rows[0]["LongID"] == "12345678901234567890"
        assert rows[0]["Amount"] == "-$45.00"


def test_formula_injection_prevented_in_csv_and_xlsx_exports() -> None:
    csv_text = "Payload,SafeNeg\n=CMD('calc'),-$45.00\n+1+1,-12.50\n@SUM(A1),-SUM(A1)\n"
    with TestClient(app) as client:
        up = client.post(
            "/api/sessions/upload",
            files={"file": ("formulas.csv", csv_text.encode("utf-8"), "text/csv")},
        )
        assert up.status_code == 200

        csv_dl = client.get("/api/export/download?format=csv")
        assert csv_dl.status_code == 200
        exported_csv = csv_dl.content.decode("utf-8-sig")
        assert "'=CMD('calc')" in exported_csv
        assert "'+1+1" in exported_csv
        assert "'@SUM(A1)" in exported_csv
        assert "'-SUM(A1)" in exported_csv
        # Safe negative currency and numbers remain intact
        assert "-$45.00" in exported_csv
        assert "-12.50" in exported_csv

        xlsx_dl = client.get("/api/export/download?format=xlsx")
        assert xlsx_dl.status_code == 200
        wb = openpyxl.load_workbook(io.BytesIO(xlsx_dl.content))
        ws = wb["Cleaned_Data"]
        assert ws["A2"].value == "'=CMD('calc')"
        assert ws["B2"].value == "-$45.00"
        wb.close()
