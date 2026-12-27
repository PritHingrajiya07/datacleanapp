"""Regression tests for bugs found during the QA review (CSV parsing, Excel sheets, preview, charts)."""

from __future__ import annotations

import io

import openpyxl
import pandas as pd
from fastapi.testclient import TestClient

from app.main import app

XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def _upload(client: TestClient, name: str, data: bytes, mime: str = "text/csv"):
    return client.post("/api/sessions/upload", files={"file": (name, data, mime)})


def test_csv_row_with_extra_values_is_rejected_instead_of_shifting_columns() -> None:
    with TestClient(app) as client:
        resp = _upload(client, "ragged.csv", b"A,B\n1,2,3\n4,5\n")
        assert resp.status_code == 400
        assert "Row 2 has 3 values" in resp.json()["detail"]


def test_csv_trailing_empty_delimiters_are_accepted() -> None:
    with TestClient(app) as client:
        assert _upload(client, "trailing.csv", b"A,B\n1,2,\n3,4,\n").status_code == 200
        rows = client.get("/api/dataset/rows").json()["rows"]
        assert rows[0]["A"] == "1" and rows[0]["B"] == "2"


def test_semicolon_and_tab_separated_csv_are_detected() -> None:
    with TestClient(app) as client:
        semi = _upload(client, "semi.csv", b"Name;Age;City\nAnn;30;Rome\n")
        assert [c["name"] for c in semi.json()["columns"]] == ["Name", "Age", "City"]
        tab = _upload(client, "tab.csv", b"Name\tAge\nAnn\t30\n")
        assert [c["name"] for c in tab.json()["columns"]] == ["Name", "Age"]


def _xlsx_bytes(sheets: dict[str, pd.DataFrame]) -> bytes:
    buf = io.BytesIO()
    with pd.ExcelWriter(buf, engine="openpyxl") as writer:
        for name, df in sheets.items():
            df.to_excel(writer, index=False, sheet_name=name)
    return buf.getvalue()


def test_excel_decimal_column_with_blanks_is_numeric() -> None:
    data = _xlsx_bytes({"Prices": pd.DataFrame({"Price": [1.5, None, 3.25]})})
    with TestClient(app) as client:
        meta = _upload(client, "prices.xlsx", data, XLSX_MIME).json()
        assert meta["columns"][0]["kind"] == "number"


def test_empty_first_sheet_is_skipped_and_empty_sheets_still_export() -> None:
    data = _xlsx_bytes({"Cover": pd.DataFrame(), "Data": pd.DataFrame({"City": ["NY", "LA"]})})
    with TestClient(app) as client:
        meta = _upload(client, "book.xlsx", data, XLSX_MIME).json()
        assert meta["sheet_name"] == "Data"
        dl = client.get("/api/export/download?format=xlsx")
        assert dl.status_code == 200
        wb = openpyxl.load_workbook(io.BytesIO(dl.content))
        assert wb.sheetnames == ["Cover", "Data"]
        assert wb["Data"]["A2"].value == "NY"


def test_preview_treats_header_renames_as_renames_not_new_columns() -> None:
    with TestClient(app) as client:
        _upload(client, "h.csv", b"First Name,Last Name\nann,lee\nbob,kim\n")
        prev = client.post(
            "/api/operations/preview",
            json={"operation": "clean_headers", "columns": [], "params": {"style": "snake"}},
        ).json()
        assert prev["cells_affected"] == 0
        assert prev["changed_cells"] == []
        assert "2 column header(s) renamed" in prev["note"]


def test_preview_with_removed_rows_explains_instead_of_highlighting() -> None:
    with TestClient(app) as client:
        _upload(client, "d.csv", b"A,B\n1,x\n1,x\n2,y\n")
        prev = client.post(
            "/api/operations/preview",
            json={"operation": "remove_duplicates", "columns": [], "params": {"keep": "first"}},
        ).json()
        assert prev["rows_delta"] == -1
        assert prev["changed_cells"] == []
        assert "1 row(s) will be removed" in prev["note"]


def test_boolean_slicer_uses_yes_no_and_negative_money_format() -> None:
    csv_text = (
        "Product,Is Verified,Price\n"
        "A,yes,$10\nB,1,$20\nC,TRUE,(5.50)\nD,no,$7\nE,0,$3\nF,False,$9\n"
    )
    with TestClient(app) as client:
        _upload(client, "b.csv", csv_text.encode())
        body = client.get("/api/analytics/visuals").json()
        slicer = next(s for s in body["slicer_options"] if s["column"] == "Is Verified")
        assert sorted(slicer["values"]) == ["No", "Yes"]

        filtered = client.post("/api/analytics/visuals", json={"slicers": {"Is Verified": ["Yes"]}}).json()
        assert filtered["row_count"] == 3

        kpis = next(c for c in body["charts"] if c["chart_type"] == "kpi_cards")["kpis"]
        price_kpi = next(k for k in kpis if "Price" in k["title"])
        assert "Min -$5.50" in price_kpi["subtitle"]


def _orders_csv() -> bytes:
    rows = ["Order Date,Product,City,Unit Price,Quantity,Is Active"]
    products = ["Laptop", "Phone", "Tablet", "Monitor", "Mouse", "Desk", "Chair", "Lamp", "Cable", "Bag", "Pen", "Router"]
    cities = ["Bristol, Uk", "bristol, uk", "BRISTOL , UK", "Leeds, Uk", "Paris, France"]
    for i in range(120):
        month = (i % 6) + 1
        rows.append(
            f"2024-{month:02d}-{(i % 27) + 1:02d},{products[i % len(products)]},"
            f"\"{cities[i % len(cities)]}\",{10 + (i % 7) * 5},{1 + i % 4},{'yes' if i % 3 else 'no'}"
        )
    return ("\n".join(rows) + "\n").encode()


def test_default_charts_use_combo_and_ranking_without_histogram() -> None:
    with TestClient(app) as client:
        assert _upload(client, "orders.csv", _orders_csv()).status_code == 200
        body = client.get("/api/analytics/visuals").json()
        by_type = {c["chart_type"]: c for c in body["charts"]}
        assert "histogram" not in by_type
        combo = by_type["combo"]
        assert [s["key"] for s in combo["series"]] == ["value", "line"]
        assert combo["data"][0]["label"] == "Jan 2024"  # friendly month labels, in date order
        assert all("line" in point for point in combo["data"])
        assert "Revenue" in body["detected_measures"]  # Unit Price x Quantity
        assert "Unit Price × Quantity" in combo["formula_note"]
        ranking = by_type["horizontal_bar"]
        assert ranking["config"]["x_col"] == "Product"  # 12 products: a Top 10 ranking
        # Case / spacing variants of the same city are one group, shown with normal capitals.
        city_slicer = next(s for s in body["slicer_options"] if s["column"] == "City")
        assert sorted(city_slicer["values"]) == ["Bristol, Uk", "Leeds, Uk", "Paris, France"]


def test_city_slicer_filters_all_spelling_variants_and_custom_combo_chart() -> None:
    with TestClient(app) as client:
        assert _upload(client, "orders.csv", _orders_csv()).status_code == 200
        resp = client.post(
            "/api/analytics/visuals",
            json={
                "slicers": {"City": ["Bristol, Uk"]},
                "custom_charts": [
                    {
                        "id": "custom_1",
                        "chart_type": "combo",
                        "x_col": "Product",
                        "y_col": "Revenue",
                        "agg": "sum",
                        "line_col": "Quantity",
                    }
                ],
            },
        )
        assert resp.status_code == 200, resp.text
        body = resp.json()
        assert body["row_count"] == 72  # 3 of every 5 rows are a Bristol spelling
        custom = next(c for c in body["charts"] if c["id"] == "custom_1")
        assert custom["chart_type"] == "combo" and custom["config"]["is_custom"] is True
        assert custom["series"][1]["label"] == "Total Quantity"


def test_quick_clean_all_sheets_cleans_every_sheet_and_exports_one_workbook() -> None:
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Orders"
    ws.append(["Customer", "City"])
    ws.append(["  ann  ", "rome "])
    ws.append(["  ann  ", "rome "])  # duplicate
    ws.append([None, None])  # empty row
    leads = wb.create_sheet("Leads")
    leads.append(["name", "email"])
    leads.append(["bob", "bob@example.com"])  # already clean
    wb.create_sheet("Notes")  # empty sheet
    buf = io.BytesIO()
    wb.save(buf)

    with TestClient(app) as client:
        assert _upload(client, "book.xlsx", buf.getvalue(), XLSX_MIME).status_code == 200
        resp = client.post("/api/operations/quick-clean-all-sheets", json={"auto_fix": False})
        assert resp.status_code == 200, resp.text
        summary = resp.json()["summary"]
        assert "Orders: cleaned (3 → 1 rows" in summary
        assert "Leads: already clean" in summary
        assert "Notes: skipped (empty sheet)" in summary
        assert resp.json()["dataset"]["row_count"] == 1  # Orders is the open sheet

        # Undo works per sheet: Orders goes back to its 3 uploaded rows.
        assert client.post("/api/dataset/undo").json()["row_count"] == 3
        assert client.post("/api/dataset/redo").json()["row_count"] == 1

        xlsx = client.get("/api/export/download", params={"format": "xlsx", "delete_session": "false"})
        book = openpyxl.load_workbook(io.BytesIO(xlsx.content))
        assert book.sheetnames == ["Orders", "Leads", "Notes"]
        assert [c.value for c in book["Orders"][2]] == ["ann", "rome"]


def test_quick_clean_all_sheets_needs_a_multi_sheet_workbook() -> None:
    with TestClient(app) as client:
        assert _upload(client, "one.csv", b"A,B\n1,2\n").status_code == 200
        resp = client.post("/api/operations/quick-clean-all-sheets", json={})
        assert resp.status_code == 400
        assert "only one sheet" in resp.json()["detail"]


def test_csv_utf16_bom_and_cr_only_line_endings_upload() -> None:
    with TestClient(app) as client:
        r1 = _upload(client, "utf16.csv", "Name,City\nAlice,Rome\n".encode("utf-16"))
        assert r1.status_code == 200, r1.text
        assert r1.json()["row_count"] == 1

        r2 = _upload(client, "cr.csv", b"Name,City\rAlice,Rome\rBob,Paris\r")
        assert r2.status_code == 200, r2.text
        assert r2.json()["row_count"] == 2
