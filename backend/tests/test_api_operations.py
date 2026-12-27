"""Tests for all 17 cleaning operations, preview diff, pagination, undo/redo (20+ steps), and reset."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import app


def _upload_sample_csv(client: TestClient, csv_text: str) -> None:
    resp = client.post(
        "/api/sessions/upload",
        files={"file": ("test_data.csv", csv_text.encode("utf-8"), "text/csv")},
    )
    assert resp.status_code == 200, resp.text


def test_preview_and_apply_all_17_operations() -> None:
    csv_text = (
        " First Name ,Last Name,Full Tag,Join Date,Price,Score,Email,Phone,Status,Zip Code,EmptyCol\n"
        "  alice ,  smith ,eng - lead,2024-01-15,\"$1,250.5\",10.456,  ALICE@TEST.COM ,(555) 123-4567,yes,00501,\n"
        "  alice ,  smith ,eng - lead,2024-01-15,\"$1,250.5\",10.456,  ALICE@TEST.COM ,(555) 123-4567,yes,00501,\n"
        "bob,jones,sales - rep,25/02/2024,999.99,,bob@test.com,555.987.6543,no,10001,\n"
        "   ,   ,   ,   ,   ,   ,   ,   ,   ,   ,\n"
    )

    with TestClient(app) as client:
        _upload_sample_csv(client, csv_text)

        # 14. Remove empty rows & columns (preview first, then apply)
        prev = client.post(
            "/api/operations/preview",
            json={"operation": "remove_empty", "columns": [], "params": {"drop_rows": True, "drop_cols": True}},
        )
        assert prev.status_code == 200
        assert prev.json()["requires_confirmation"] is True
        assert prev.json()["rows_delta"] == -1
        assert prev.json()["cols_delta"] == -1

        r14 = client.post(
            "/api/operations/apply",
            json={"operation": "remove_empty", "columns": [], "params": {"drop_rows": True, "drop_cols": True}},
        )
        assert r14.status_code == 200
        assert r14.json()["dataset"]["row_count"] == 3

        # 13. Clean headers -> snake_case
        r13 = client.post(
            "/api/operations/apply",
            json={"operation": "clean_headers", "columns": [], "params": {"style": "snake"}},
        )
        assert r13.status_code == 200
        col_names = [c["name"] for c in r13.json()["dataset"]["columns"]]
        assert "first_name" in col_names
        assert "zip_code" in col_names

        # 1. Trim whitespace (with preview cell count check)
        p1 = client.post(
            "/api/operations/preview",
            json={"operation": "trim_whitespace", "columns": ["first_name", "last_name", "email"], "params": {}},
        )
        assert p1.status_code == 200
        assert p1.json()["cells_affected"] > 0
        assert len(p1.json()["changed_cells"]) > 0

        r1 = client.post(
            "/api/operations/apply",
            json={"operation": "trim_whitespace", "columns": ["first_name", "last_name", "email"], "params": {}},
        )
        assert r1.status_code == 200

        # 10. Remove duplicates
        r10 = client.post(
            "/api/operations/apply",
            json={"operation": "remove_duplicates", "columns": [], "params": {"keep": "first"}},
        )
        assert r10.status_code == 200
        assert r10.json()["dataset"]["row_count"] == 2

        # 2. Merge columns
        r2 = client.post(
            "/api/operations/apply",
            json={
                "operation": "merge_columns",
                "columns": ["first_name", "last_name"],
                "params": {"separator": " ", "new_column": "full_name", "drop_source": False},
            },
        )
        assert r2.status_code == 200

        # 3. Split column
        r3 = client.post(
            "/api/operations/apply",
            json={
                "operation": "split_column",
                "columns": ["full_tag"],
                "params": {"delimiter": " - ", "left_column": "dept", "right_column": "role", "drop_source": True},
            },
        )
        assert r3.status_code == 200

        # 4. Standardize dates
        r4 = client.post(
            "/api/operations/apply",
            json={"operation": "standardize_dates", "columns": ["join_date"], "params": {"date_format": "YYYY-MM-DD"}},
        )
        assert r4.status_code == 200

        # 5. Format currency
        r5 = client.post(
            "/api/operations/apply",
            json={"operation": "format_currency", "columns": ["price"], "params": {"currency": "$"}},
        )
        assert r5.status_code == 200

        # 7. Change case
        r7 = client.post(
            "/api/operations/apply",
            json={"operation": "change_case", "columns": ["full_name"], "params": {"case_mode": "title"}},
        )
        assert r7.status_code == 200

        # 8. Round decimals
        r8 = client.post(
            "/api/operations/apply",
            json={"operation": "round_decimals", "columns": ["score"], "params": {"mode": "numeric", "decimals": 1}},
        )
        assert r8.status_code == 200

        # 9. Missing values -> zero
        r9 = client.post(
            "/api/operations/apply",
            json={"operation": "missing_values", "columns": ["score"], "params": {"strategy": "zero"}},
        )
        assert r9.status_code == 200

        # 11. Find and replace
        r11 = client.post(
            "/api/operations/apply",
            json={
                "operation": "find_replace",
                "columns": ["dept"],
                "params": {"find_text": "eng", "replace_text": "engineering", "exact_match": True, "case_sensitive": False},
            },
        )
        assert r11.status_code == 200

        # 15. Special characters -> digits_only
        r15 = client.post(
            "/api/operations/apply",
            json={"operation": "special_characters", "columns": ["phone"], "params": {"mode": "digits_only"}},
        )
        assert r15.status_code == 200

        # 6. Auto-fix data types
        r6 = client.post(
            "/api/operations/apply",
            json={"operation": "auto_fix", "columns": ["email", "status", "zip_code"], "params": {}},
        )
        assert r6.status_code == 200

        # 12. Manage columns -> rename
        r12 = client.post(
            "/api/operations/apply",
            json={"operation": "manage_columns", "columns": ["phone"], "params": {"action": "rename", "new_name": "phone_digits"}},
        )
        assert r12.status_code == 200

        # 16. Filter rows -> keep engineering
        r16 = client.post(
            "/api/operations/apply",
            json={
                "operation": "filter_rows",
                "columns": ["dept"],
                "params": {"operator": "equals", "value": "engineering", "action": "keep", "case_sensitive": False},
            },
        )
        assert r16.status_code == 200
        assert r16.json()["dataset"]["row_count"] == 1

        # Verify rows endpoint + dataset info endpoint
        rows_resp = client.get("/api/dataset/rows?page=1&page_size=50")
        assert rows_resp.status_code == 200
        row0 = rows_resp.json()["rows"][0]
        assert row0["full_name"] == "Alice Smith"
        assert row0["zip_code"] == "00501"
        assert row0["phone_digits"] == "5551234567"
        assert row0["price"] == "$1,250.50"
        assert row0["join_date"] == "2024-01-15"

        info_resp = client.get("/api/dataset/info")
        assert info_resp.status_code == 200
        assert info_resp.json()["row_count"] == 1

        # 17. Quick Clean All + failed operation leaves data unchanged
        bad = client.post(
            "/api/operations/apply",
            json={"operation": "split_column", "columns": ["non_existent"], "params": {"delimiter": ",", "left_column": "a", "right_column": "b"}},
        )
        assert bad.status_code == 400
        assert client.get("/api/dataset").json()["row_count"] == 1

        qc = client.post(
            "/api/operations/apply",
            json={"operation": "quick_clean_all", "columns": [], "params": {"auto_fix": True}},
        )
        assert qc.status_code == 200


def test_undo_redo_20_plus_steps_and_reset() -> None:
    csv_text = "Name,Val\n  a  ,1\n  b  ,2\n"
    with TestClient(app) as client:
        _upload_sample_csv(client, csv_text)

        # Apply 22 steps so undo stack exceeds 20 steps
        for i in range(22):
            resp = client.post(
                "/api/operations/apply",
                json={
                    "operation": "find_replace",
                    "columns": ["Val"],
                    "params": {
                        "find_text": str(i + 1),
                        "replace_text": str(i + 2),
                        "exact_match": True,
                        "case_sensitive": True,
                    },
                },
            )
            assert resp.status_code == 200

        meta = client.get("/api/dataset").json()
        assert meta["undo_count"] == 22

        # Undo 20 times and redo once
        for _ in range(20):
            u = client.post("/api/dataset/undo")
            assert u.status_code == 200
        assert client.get("/api/dataset").json()["can_redo"] is True

        r = client.post("/api/dataset/redo")
        assert r.status_code == 200

        # Reset back to original
        rst = client.post("/api/dataset/reset")
        assert rst.status_code == 200
        assert rst.json()["history"] == []
        rows = client.get("/api/dataset/rows?position=top&page_size=1").json()["rows"]
        assert rows[0]["Val"] == "1"

        bottom_rows = client.get("/api/dataset/rows?position=bottom&page_size=1").json()["rows"]
        assert bottom_rows[0]["Val"] == "2"
        assert bottom_rows[0]["__row_index"] == 1

        # Distinct column values & list-based Excel-style column filter
        import json
        vals_resp = client.get("/api/dataset/column-values", params={"column": "Name"}).json()
        assert vals_resp["total_unique"] == 2
        assert {v["label"] for v in vals_resp["values"]} == {"  a  ", "  b  "}

        filtered = client.get(
            "/api/dataset/rows",
            params={"column_filters": json.dumps({"Name": ["  b  "]})},
        ).json()
        assert filtered["filtered_rows"] == 1
        assert filtered["rows"][0]["Val"] == "2"
