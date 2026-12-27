"""Tests for upload, sample loading, sheet selection, session isolation, and deletion."""

from __future__ import annotations

import io
import time

import openpyxl
import pandas as pd
from fastapi.testclient import TestClient

from app.config import CLOSE_GRACE_SECONDS
from app.main import app
from app.services.session_store import session_store


def _make_xlsx_bytes(sheets: dict[str, pd.DataFrame]) -> bytes:
    buf = io.BytesIO()
    with pd.ExcelWriter(buf, engine="openpyxl") as writer:
        for name, df in sheets.items():
            df.to_excel(writer, index=False, sheet_name=name)
    return buf.getvalue()


def test_health_endpoint() -> None:
    with TestClient(app) as client:
        resp = client.get("/api/health")
        assert resp.status_code == 200
        body = resp.json()
        assert body["status"] == "ok"
        assert body["max_upload_mb"] == 25
        assert body["max_undo_steps"] >= 20


def test_upload_csv_and_multi_sheet_excel_switch() -> None:
    xlsx_bytes = _make_xlsx_bytes(
        {
            "Orders": pd.DataFrame({"OrderID": ["001", "002"], "City": ["  NY ", "LA"]}),
            "Customers": pd.DataFrame({"Customer": ["alice", "bob"], "Email": ["A@TEST.COM", "B@TEST.COM"]}),
            "Untouched": pd.DataFrame({"Note": ["keep me"]}),
        }
    )

    with TestClient(app) as client:
        resp = client.post(
            "/api/sessions/upload",
            files={"file": ("multi.xlsx", xlsx_bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
        )
        assert resp.status_code == 200
        meta = resp.json()
        assert meta["sheets"] == ["Orders", "Customers", "Untouched"]
        assert meta["sheet_name"] == "Orders"
        assert meta["row_count"] == 2

        # Clean sheet 1 ('Orders')
        c1 = client.post(
            "/api/operations/apply",
            json={"operation": "trim_whitespace", "columns": ["City"], "params": {}},
        )
        assert c1.status_code == 200

        # Switch to sheet 2 ('Customers') and clean it
        sw = client.post("/api/sessions/current/sheet", json={"sheet_name": "Customers"})
        assert sw.status_code == 200
        assert sw.json()["sheet_name"] == "Customers"
        assert sw.json()["columns"][0]["name"] == "Customer"
        c2 = client.post(
            "/api/operations/apply",
            json={"operation": "change_case", "columns": ["Customer"], "params": {"case_mode": "title"}},
        )
        assert c2.status_code == 200

        # Switch BACK to 'Orders' and verify cleaned data & undo history are preserved!
        sw_back = client.post("/api/sessions/current/sheet", json={"sheet_name": "Orders"})
        assert sw_back.status_code == 200
        assert sw_back.json()["undo_count"] == 1
        orders_rows = client.get("/api/dataset/rows").json()["rows"]
        assert orders_rows[0]["City"] == "NY"

        # Download .xlsx and verify ALL 3 sheets exist inside 1 workbook with cleaned data
        dl = client.get("/api/export/download?format=xlsx")
        assert dl.status_code == 200
        wb = openpyxl.load_workbook(io.BytesIO(dl.content))
        assert wb.sheetnames == ["Orders", "Customers", "Untouched"]
        assert wb["Orders"]["B2"].value == "NY"
        assert wb["Customers"]["A2"].value == "Alice"
        assert wb["Untouched"]["A2"].value == "keep me"
        wb.close()


def test_sample_data_and_session_isolation_and_delete() -> None:
    with TestClient(app) as client_a, TestClient(app) as client_b:
        r_a = client_a.post("/api/sessions/sample", json={"sample_key": "demo_data"})
        assert r_a.status_code == 200
        assert r_a.json()["filename"] == "demo_data.xlsx"

        # Client B has no session cookie and cannot access A's dataset
        r_b = client_b.get("/api/dataset")
        assert r_b.status_code == 404

        # Client A deletes its data
        del_resp = client_a.delete("/api/sessions/current")
        assert del_resp.status_code == 200

        after_del = client_a.get("/api/dataset")
        assert after_del.status_code == 404

        # Page refresh: the close beacon fires, but the reloaded page reconnects within the
        # grace period, so the user's data and cleaning history are kept.
        r_a2 = client_a.post("/api/sessions/sample", json={"sample_key": "demo_data"})
        assert r_a2.status_code == 200
        session_id = r_a2.json()["session_id"]
        assert client_a.post("/api/sessions/current/close").status_code == 200
        assert client_a.get("/api/dataset").status_code == 200
        assert session_store.get_session(session_id).close_requested_at is None

        # Tab really closed: nothing reconnects within the grace period, so the data is wiped.
        assert client_a.post("/api/sessions/current/close").status_code == 200
        session_store._sessions[session_id].close_requested_at = time.time() - CLOSE_GRACE_SECONDS - 1
        assert session_store.cleanup_expired() == 1
        assert client_a.get("/api/dataset").status_code == 404


def test_upload_error_cases() -> None:
    with TestClient(app) as client:
        # Wrong extension
        r1 = client.post(
            "/api/sessions/upload",
            files={"file": ("notes.txt", b"hello", "text/plain")},
        )
        assert r1.status_code == 400
        assert "Unsupported file type" in r1.json()["detail"]

        # Empty file
        r2 = client.post(
            "/api/sessions/upload",
            files={"file": ("empty.csv", b"", "text/csv")},
        )
        assert r2.status_code == 400
        assert "empty" in r2.json()["detail"].lower()

        # Duplicate headers in CSV
        r3 = client.post(
            "/api/sessions/upload",
            files={"file": ("dup.csv", b"Name,Name\nAlice,Bob\n", "text/csv")},
        )
        assert r3.status_code == 400
        assert "Duplicate column" in r3.json()["detail"]

        # HTML/text disguised as .xls
        r4 = client.post(
            "/api/sessions/upload",
            files={"file": ("report.xls", b"<table><tr><td>A</td></tr></table>", "application/vnd.ms-excel")},
        )
        assert r4.status_code == 400
        assert "valid Excel (.xls)" in r4.json()["detail"]


def test_upload_xlsm_workbook_and_clean_export() -> None:
    xlsm_bytes = _make_xlsx_bytes(
        {
            "MacroSheet": pd.DataFrame({"Code": ["00501", "00999"], "Name": ["  alice  ", "BOB"]}),
            "SecondSheet": pd.DataFrame({"Val": [10, 20]}),
        }
    )
    with TestClient(app) as client:
        up = client.post(
            "/api/sessions/upload",
            files={"file": ("report.xlsm", xlsm_bytes, "application/vnd.ms-excel.sheet.macroEnabled.12")},
        )
        assert up.status_code == 200
        meta = up.json()
        assert meta["sheets"] == ["MacroSheet", "SecondSheet"]
        rows = client.get("/api/dataset/rows").json()["rows"]
        assert rows[0]["Code"] == "00501"

        res = client.post(
            "/api/operations/apply",
            json={"operation": "trim_whitespace", "columns": ["Name"], "params": {}},
        )
        assert res.status_code == 200
        dl = client.get("/api/export/download?format=xlsx")
        assert dl.status_code == 200
        wb = openpyxl.load_workbook(io.BytesIO(dl.content))
        assert wb.sheetnames == ["MacroSheet", "SecondSheet"]
        assert wb["MacroSheet"]["B2"].value == "alice"
        wb.close()


def test_xls_and_xlsb_validation_and_loader_helpers(monkeypatch, tmp_path) -> None:
    import datetime as dt
    import zipfile
    import xlrd

    from app.services import file_validator

    # Verify OLE2 header passes .xls byte validation and ZIP passes .xlsb validation
    file_validator._validate_excel_bytes(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1payload", ".xls")
    xlsb_buf = io.BytesIO()
    with zipfile.ZipFile(xlsb_buf, "w") as zf:
        zf.writestr("[Content_Types].xml", "<Types/>")
        zf.writestr("xl/workbook.bin", b"binary")
    file_validator._validate_excel_bytes(xlsb_buf.getvalue(), ".xlsb")

    # Mock xlrd.open_workbook to verify leading zeros, dates, numbers, and blanks
    class _FakeCell:
        def __init__(self, ctype, value):
            self.ctype = ctype
            self.value = value

    class _FakeXlsSheet:
        nrows = 3
        ncols = 3
        _grid = [
            [_FakeCell(xlrd.XL_CELL_TEXT, "Zip"), _FakeCell(xlrd.XL_CELL_TEXT, "OrderDate"), _FakeCell(xlrd.XL_CELL_TEXT, "Qty")],
            [_FakeCell(xlrd.XL_CELL_TEXT, "00501"), _FakeCell(xlrd.XL_CELL_DATE, 45306.0), _FakeCell(xlrd.XL_CELL_NUMBER, 5.0)],
            [_FakeCell(xlrd.XL_CELL_TEXT, "07030"), _FakeCell(xlrd.XL_CELL_EMPTY, ""), _FakeCell(xlrd.XL_CELL_NUMBER, 12.0)],
        ]

        def cell(self, r, c):
            return self._grid[r][c]

    class _FakeXlsWb:
        datemode = 0

        def sheet_names(self):
            return ["Sheet1"]

        def sheet_by_name(self, name):
            assert name == "Sheet1"
            return _FakeXlsSheet()

        def release_resources(self):
            return None

    monkeypatch.setattr(xlrd, "open_workbook", lambda filename: _FakeXlsWb())
    monkeypatch.setattr(xlrd, "xldate_as_datetime", lambda val, dm: dt.datetime(2024, 1, 15))
    xls_path = tmp_path / "legacy.xls"
    xls_path.write_bytes(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1")
    df_xls, sheet_xls, sheets_xls = file_validator._load_excel_from_path(xls_path)
    assert sheet_xls == "Sheet1"
    assert sheets_xls == ["Sheet1"]
    assert df_xls["Zip"].iloc[0] == "00501"
    assert df_xls["OrderDate"].iloc[0] == "2024-01-15"
    assert int(df_xls["Qty"].iloc[0]) == 5

    # Mock pyxlsb.open_workbook to verify .xlsb cell extraction
    import pyxlsb

    Cell = pyxlsb.worksheet.Cell

    class _FakeXlsbWs:
        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def rows(self, sparse=False):
            yield [Cell(0, 0, "Zip"), Cell(0, 1, "Amount")]
            yield [Cell(1, 0, "00501"), Cell(1, 1, 150.0)]

    class _FakeXlsbWb:
        sheets = ["Main"]

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def get_sheet(self, name):
            assert name == "Main"
            return _FakeXlsbWs()

    monkeypatch.setattr(pyxlsb, "open_workbook", lambda path: _FakeXlsbWb())
    xlsb_path = tmp_path / "binary.xlsb"
    xlsb_path.write_bytes(xlsb_buf.getvalue())
    df_xlsb, sheet_xlsb, sheets_xlsb = file_validator._load_excel_from_path(xlsb_path)
    assert sheet_xlsb == "Main"
    assert sheets_xlsb == ["Main"]
    assert df_xlsb["Zip"].iloc[0] == "00501"
    assert int(df_xlsb["Amount"].iloc[0]) == 150
