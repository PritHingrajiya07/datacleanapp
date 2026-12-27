"""Tests for deterministic zero-AI Visual Analytics endpoint."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.config import DEMO_DATA_PATH
from app.main import app


def test_visual_dashboard_requires_session() -> None:
    with TestClient(app) as client:
        resp = client.get("/api/analytics/visuals")
        assert resp.status_code == 404


def test_visual_dashboard_generates_meaningful_charts_no_scatter() -> None:
    xlsx_path = DEMO_DATA_PATH
    with TestClient(app) as client:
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

        # Split City_Country to give extra categories, then generate visuals
        client.post(
            "/api/operations/apply",
            json={
                "operation": "split_column",
                "columns": ["City_Country"],
                "params": {"delimiter": ",", "left_column": "City", "right_column": "Country", "drop_source": True},
            },
        )

        vis = client.get("/api/analytics/visuals")
        assert vis.status_code == 200
        body = vis.json()

        charts = body["charts"]
        assert len(charts) >= 3
        assert body["headers_complicated"] is False

        types = {c["chart_type"] for c in charts}
        assert "kpi_cards" in types
        assert "line" in types
        assert "bar" in types
        assert "combo" in types  # columns + line by month
        assert "horizontal_bar" in types  # Top 10 ranking
        assert "histogram" not in types
        assert "scatter" not in types
        assert "column_health" not in types

        assert "Unit Price" in body["detected_measures"]
        assert "Order Date" in body["detected_dates"]
        assert "Is Verified" in body["detected_booleans"]
        # Zip Code must stay excluded from measures. In demo_data.xlsx it has ~1,500 distinct
        # values, which is above the 250-value slicer limit, so it is not offered as a slicer.
        assert "Zip Code" not in body["detected_measures"]
        slicer_cols = [s["column"] for s in body["slicer_options"]]
        assert "City" in slicer_cols
        assert "Country" in slicer_cols
        assert "Zip Code" not in slicer_cols

        for c in charts:
            assert c["insight"]
            assert c["formula_note"]


def test_visual_dashboard_minimal_csv_no_filler_or_scatter() -> None:
    csv_text = "Category,Sales,Units\nNorth,100,2\nSouth,250,5\nEast,175,3\nNorth,120,2\nSouth,300,6\n"
    with TestClient(app) as client:
        up = client.post(
            "/api/sessions/upload",
            files={"file": ("sales.csv", csv_text.encode("utf-8"), "text/csv")},
        )
        assert up.status_code == 200

        vis = client.get("/api/analytics/visuals")
        assert vis.status_code == 200
        body = vis.json()
        charts = body["charts"]
        assert len(charts) >= 2
        types = {c["chart_type"] for c in charts}
        assert "kpi_cards" in types
        assert "bar" in types
        assert "scatter" not in types
        assert "column_health" not in types


def test_visual_dashboard_date_filter_and_chart_overrides() -> None:
    xlsx_path = DEMO_DATA_PATH
    with TestClient(app) as client:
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
        total_unfiltered = up.json()["row_count"]

        # 1. Apply date filter + override line chart to non-date column + Quantity mean
        resp = client.post(
            "/api/analytics/visuals",
            json={
                "date_filter": {
                    "column": "Order Date",
                    "start_date": "2024-01-01",
                    "end_date": "2024-04-30",
                },
                "chart_overrides": {
                    "chart_trend_line": {
                        "x_col": "City_Country",
                        "y_col": "Quantity",
                        "agg": "mean",
                    },
                    "chart_category_bar": {
                        "x_col": "Is Verified",
                        "y_col": "Unit Price",
                        "agg": "max",
                    },
                },
            },
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["total_rows_unfiltered"] == total_unfiltered
        assert 0 < body["row_count"] < total_unfiltered
        assert len(body["date_filter_options"]) >= 1

        line_chart = next(c for c in body["charts"] if c["id"] == "chart_trend_line")
        assert line_chart["config"]["customized"] is True
        assert line_chart["x_label"] == "City_Country"
        assert "Average Quantity" in line_chart["y_label"]

        bar_chart = next(c for c in body["charts"] if c["id"] == "chart_category_bar")
        assert bar_chart["config"]["customized"] is True
        assert bar_chart["x_label"] == "Is Verified"
        assert "Max Unit Price" in bar_chart["y_label"]

        # 2. Out-of-range date filter returns 0 rows gracefully
        empty_resp = client.post(
            "/api/analytics/visuals",
            json={
                "date_filter": {
                    "column": "Order Date",
                    "start_date": "2099-01-01",
                    "end_date": "2099-12-31",
                },
            },
        )
        assert empty_resp.status_code == 200
        assert empty_resp.json()["row_count"] == 0


def test_visual_dashboard_slicers_filter_rows() -> None:
    csv_text = (
        "Product,City,Country,Pincode,Revenue\n"
        "Laptop,Mumbai,India,400001,1200\n"
        "Phone,Delhi,India,110001,800\n"
        "Laptop,Austin,USA,78701,1500\n"
        "Tablet,Mumbai,India,400002,600\n"
    )
    with TestClient(app) as client:
        up = client.post(
            "/api/sessions/upload",
            files={"file": ("geo_sales.csv", csv_text.encode("utf-8"), "text/csv")},
        )
        assert up.status_code == 200

        vis = client.get("/api/analytics/visuals")
        assert vis.status_code == 200
        body = vis.json()
        slicer_cols = [s["column"] for s in body["slicer_options"]]
        for expected in ("Product", "City", "Country", "Pincode"):
            assert expected in slicer_cols

        filtered = client.post(
            "/api/analytics/visuals",
            json={"slicers": {"City": ["Mumbai"]}},
        )
        assert filtered.status_code == 200
        f_body = filtered.json()
        assert f_body["total_rows_unfiltered"] == 4
        assert f_body["row_count"] == 2
        assert f_body["active_slicers"] == {"City": ["Mumbai"]}


def test_visual_dashboard_complicated_headers_guidance_and_custom_charts() -> None:
    csv_text = "col1,c2,x3\nA,10,100\nB,20,200\nA,30,300\nC,40,400\n"
    with TestClient(app) as client:
        up = client.post(
            "/api/sessions/upload",
            files={"file": ("cryptic.csv", csv_text.encode("utf-8"), "text/csv")},
        )
        assert up.status_code == 200

        vis = client.get("/api/analytics/visuals")
        assert vis.status_code == 200
        body = vis.json()
        assert body["headers_complicated"] is True
        assert body["guidance_message"]
        assert "scatter" not in {c["chart_type"] for c in body["charts"]}

        custom_resp = client.post(
            "/api/analytics/visuals",
            json={
                "custom_charts": [
                    {
                        "id": "custom_1",
                        "chart_type": "horizontal_bar",
                        "title": "Custom x3 by col1",
                        "x_col": "col1",
                        "y_col": "x3",
                        "agg": "sum",
                        "granularity": "auto",
                    }
                ]
            },
        )
        assert custom_resp.status_code == 200
        c_body = custom_resp.json()
        custom_chart = next(c for c in c_body["charts"] if c["id"] == "custom_1")
        assert custom_chart["chart_type"] == "horizontal_bar"
        assert custom_chart["title"] == "Custom x3 by col1"
        assert custom_chart["config"]["is_custom"] is True
        assert len(custom_chart["data"]) == 3


def test_visual_dashboard_custom_kpis_all_columns_and_aggregations() -> None:
    csv_text = (
        "Product,City,Revenue,Quantity\n"
        "Laptop,Mumbai,1200,2\n"
        "Phone,Delhi,800,4\n"
        "Laptop,Mumbai,1500,3\n"
        "Tablet,Pune,600,1\n"
    )
    with TestClient(app) as client:
        up = client.post(
            "/api/sessions/upload",
            files={"file": ("kpi_test.csv", csv_text.encode("utf-8"), "text/csv")},
        )
        assert up.status_code == 200

        resp = client.post(
            "/api/analytics/visuals",
            json={
                "slicers": {"City": ["Mumbai"]},
                "custom_kpis": [
                    {"id": "kpi_1", "column": "Product", "agg": "nunique", "title": "Unique Products"},
                    {"id": "kpi_2", "column": "Quantity", "agg": "sum", "title": "Total Qty"},
                    {"id": "kpi_3", "column": "City", "agg": "count"},
                ],
            },
        )
        assert resp.status_code == 200
        body = resp.json()
        kpi_section = next(c for c in body["charts"] if c["chart_type"] == "kpi_cards")
        custom_items = [k for k in kpi_section["kpis"] if k.get("is_custom")]
        assert len(custom_items) == 3

        by_id = {k["id"]: k for k in custom_items}
        assert by_id["kpi_1"]["title"] == "Unique Products"
        assert by_id["kpi_1"]["value"] == "1"  # Only Laptop in Mumbai
        assert by_id["kpi_2"]["title"] == "Total Qty"
        assert by_id["kpi_2"]["value"] == "5"  # 2 + 3 in Mumbai
        assert by_id["kpi_3"]["title"] == "Count City"
        assert by_id["kpi_3"]["value"] == "2"
