# DataClean Studio

DataClean Studio is a full-stack web application for cleaning messy Excel (`.xlsx`, `.xlsm`, `.xls`, `.xlsb`) and CSV (`.csv`) datasets, previewing cell-level diffs before applying changes, managing multi-sheet workbooks with 25-step Undo/Redo, exporting formula-safe cleaned files, and generating deterministic KPIs and interactive charts.

---

## Languages, Frameworks & Libraries

| Layer | Language / Tool | Key Libraries & Versions |
|---|---|---|
| **Backend API** | Python 3.10+ | `fastapi >=0.115.0,<1.0`, `uvicorn[standard] >=0.30.0,<1.0`, `python-multipart >=0.0.9,<1.0`, Pydantic v2 (via FastAPI) |
| **Data Processing** | Python | `pandas >=2.2.0,<4.0`, `numpy >=1.26.0,<3.0` |
| **Excel Engines** | Python | `openpyxl >=3.1.0,<4.0` (`.xlsx`/`.xlsm` reader), `xlsxwriter >=3.2.0,<4.0` (`.xlsx` writer), `xlrd >=2.0.1,<3.0` (`.xls` reader), `pyxlsb >=1.0.10,<2.0` (`.xlsb` reader) |
| **Backend Tests** | Python | `pytest >=8.3.0,<9.0.0`, `httpx >=0.27.0` |
| **Frontend UI** | TypeScript `^5.6.3`, TSX, CSS | `react ^18.3.1`, `react-dom ^18.3.1`, `react-router-dom ^6.28.0` |
| **Build & Styling** | Node.js / CSS | `vite ^5.4.10`, `@vitejs/plugin-react ^4.3.3`, `tailwindcss ^3.4.14`, `autoprefixer ^10.4.20`, `postcss ^8.4.49`, `clsx`, `tailwind-merge` |
| **Tables, Charts & UI** | TypeScript | `@tanstack/react-table ^8.20.5`, `@tanstack/react-virtual ^3.10.8`, `recharts ^2.15.4`, `@radix-ui/react-dialog ^1.1.2`, `lucide-react ^0.460.0`, `html-to-image ^1.11.13` |
| **Launcher** | Windows Batch | `start.bat` (auto-creates `backend\.venv` and launches Uvicorn) |

---

## How the Project Works

```mermaid
flowchart LR
  User["Browser (React 18 + Vite/Static)"] -->|"HTTP + HttpOnly Cookie (dataclean_session)"| Proxy["Vite Proxy (:5173 -> :8000) or FastAPI SPA (:8000)"]
  Proxy --> Routers["FastAPI Routers (/api/sessions, /dataset, /operations, /export, /analytics)"]
  Routers --> Validator["file_validator.py (magic bytes, CSV delimiter, leading-zero/ID safety)"]
  Routers --> Store["session_store.py (in-memory per-sheet DataFrames + temp dir)"]
  Routers --> Cleaning["cleaning_service.py -> data_cleaner/cleaner.py (17 pandas ops)"]
  Cleaning --> Preview["diff_preview.py (vectorized diff + server pagination/filter/sort)"]
  Routers --> Export["export_service.py (xlsxwriter multi-sheet, CSV, zip, formula guard)"]
  Routers --> Analytics["analytics_service.py (deterministic profiling, KPIs, charts, slicers)"]
```

### Request & Data Lifecycle

1. **Upload & Strict Validation (`sessions.py` -> `file_validator.py`)**
   - Reads streamed uploads up to `MAX_UPLOAD_MB` (default `25 MB`), sanitizes filenames, and validates file signatures (ZIP/OOXML structure for `.xlsx`/`.xlsm`/`.xlsb`, OLE2 header for `.xls`, binary/null-byte rejection and multi-encoding decoding for `.csv`).
   - Preserves leading zeros and long numeric IDs (`>= 12` digits stored as text) and inspects duplicate/blank headers and ragged CSV row lengths.
   - Creates an isolated temporary directory (`SESSION_BASE_DIR/<hex>`) and stores an `HttpOnly` cookie (`dataclean_session`).

2. **Isolated Multi-Sheet Session Store (`session_store.py`)**
   - Each session stores a `SessionState` with a `dict[str, SheetState]` keyed by worksheet name (or `"__csv__"` for CSVs).
   - Every sheet maintains independent `original_df`, `current_df`, `undo_stack` (up to `MAX_UNDO_STEPS = 25`), `redo_stack`, and `history`.
   - A background `lifespan` reaper loop in `main.py` deletes expired sessions after `SESSION_TTL_SECONDS` (`3600s` inactivity) or `CLOSE_GRACE_SECONDS` (`30s` after a tab `pagehide` beacon when the page does not reconnect).

3. **Data Table Querying & Dry-Run Diff Preview (`dataset.py`, `operations.py`, `diff_preview.py`)**
   - `GET /api/dataset/rows` filters, searches, sorts, and slices pages server-side (`query_dataframe_page`), preserving `__row_index` and converting numbers larger than `Number.MAX_SAFE_INTEGER` to strings for JSON safety.
   - `POST /api/operations/preview` executes one of the 17 operations in `data_cleaner/cleaner.py` via `cleaning_service.py` without mutating the session, then `build_preview_diff` uses NumPy comparison (`_changed_positions`) to return affected counts, confirmation warnings, and highlighted cell diffs (up to 1,500 visible cells).
   - `POST /api/operations/apply` commits the transformed DataFrame and pushes an undo snapshot. `POST /api/operations/quick-clean-all-sheets` runs `quick_clean_all` across every worksheet in a workbook.

4. **Safe Export (`export.py` -> `export_service.py`)**
   - Collects all worksheets (reloading unvisited sheets if needed) and writes multi-sheet `.xlsx` (via `xlsxwriter` with `strings_to_formulas=False`), UTF-8 BOM `.csv`, or a `.zip` containing both.
   - `sanitize_formula_value` prefixes potentially executable cell text (`=`, `+`, `@`, `\t`, `\r`, or non-numeric `-`) with `'` to prevent spreadsheet formula injection.
   - Streams the file via `FileResponse` and removes the temporary artifact (and optionally deletes the whole session) in a FastAPI `BackgroundTask`.

5. **Deterministic Visual Analytics (`analytics.py` -> `analytics_service.py` -> `VisualPage.tsx`)**
   - Profiles column types (dates, numeric measures, low-cardinality categories, booleans, and derived `Revenue = price * quantity` when both exist) without external AI calls.
   - Applies active `date_filter` and multi-select `slicers` (normalizing case/spacing variants), computes Executive KPI cards and chart series (`combo`, `line`, `horizontal_bar`, `bar`, `pie`, `donut`, `grouped_bar`), and exports the dashboard as a PNG via `html-to-image` (`toCanvas` + `finishPicture`).

6. **Frontend Serving (`main.py` & `vite.config.ts`)**
   - In production (`start.bat` or standalone Uvicorn), `main.py` serves `frontend/dist` and routes `/api/*` directly.
   - In development (`npm run dev` on port `5173`), `vite.config.ts` proxies `/api` requests to `http://127.0.0.1:8000`.

---

## Complete File & Folder Code Reference

### Root Files

| File | Language | Purpose & Code Summary |
|---|---|---|
| `start.bat` | Windows Batch | One-click launcher: locates Python 3.10+, repairs/creates `backend\.venv`, installs `backend\requirements.txt`, builds `frontend\dist` via `npm` if missing, opens `http://127.0.0.1:8000`, and starts `uvicorn app.main:app`. |
| `demo_data.xlsx` | Excel Workbook | Built-in sample workbook loaded by **Try Demo Data** (`SAMPLE_DATASETS["demo_data"]`). |
| `README.md` | Markdown | Project setup, architecture, API reference, and file-by-file code documentation. |
| `.gitignore` | Gitignore | Excludes `backend/.venv/`, `frontend/node_modules/`, `__pycache__/`, `*.pyc`, `.pytest_cache/`, and `*.tsbuildinfo` while keeping `frontend/dist`. |

---

### Backend (`backend/`)

| File | Language | Purpose & Code Summary |
|---|---|---|
| `backend/requirements.txt` | Text | Production Python dependencies (`fastapi`, `uvicorn[standard]`, `python-multipart`, `pandas`, `numpy`, `openpyxl`, `xlsxwriter`, `xlrd`, `pyxlsb`). |
| `backend/requirements-dev.txt` | Text | Includes `-r requirements.txt` plus `httpx` and `pytest` for running the test suite. |
| `backend/pytest.ini` | INI | Configures `testpaths = tests`, `-q -p no:cacheprovider`, and deprecation warning filters. |

#### `backend/app/`

| File | Key Symbols & Code |
|---|---|
| `backend/app/__init__.py` | Package marker for `app`. |
| `backend/app/config.py` | Environment-driven limits and paths: `WEBSITE_ROOT`, `MAX_UPLOAD_MB` (`25`), `MAX_ROWS` (`250000`), `MAX_COLS` (`500`), `MAX_UNDO_STEPS` (`25`), `SESSION_TTL_SECONDS` (`3600`), `CLEANUP_INTERVAL_SECONDS` (`60`), `CLOSE_GRACE_SECONDS` (`30`), `SESSION_COOKIE_NAME`, `SESSION_BASE_DIR`, `ALLOWED_ORIGINS`, `SAMPLE_DATASETS`. |
| `backend/app/main.py` | Creates FastAPI `app` with `lifespan` background session-cleanup loop (`_reaper_loop`), `CORSMiddleware`, `global_exception_handler` (prevents traceback leakage), `GET /api/health`, mounts all 5 API routers, and serves `frontend/dist` SPA assets (`serve_spa`). |

#### `backend/app/models/`

| File | Key Symbols & Code |
|---|---|
| `backend/app/models/__init__.py` | Package marker for `app.models`. |
| `backend/app/models/schemas.py` | Pydantic v2 schemas: `ColumnSchema`, `ColumnInfoDetail`, `HistoryEntry`, `DatasetMetaResponse`, `RowsPageResponse`, `DatasetInfoResponse`, `SheetSelectRequest`, `SampleLoadRequest`, `OperationRequest`, `ColumnValueOption`, `ColumnValuesResponse`, `ChangedCell`, `PreviewDiffResponse`, `QuickCleanSheetsRequest`, `ApplyOperationResponse`, `ExportSummaryResponse`, `DateFilterSpec`, `ChartConfigOverride`, `CustomChartSpec`, `CustomKpiSpec`, `VisualQueryRequest`, `DateRangeOption`, `SlicerColumnOption`, `ColumnOption`, `ChartConfigSpec`, `KpiCardItem`, `ChartSeries`, `VisualChart`, `VisualDashboardResponse`. |

#### `backend/app/routers/`

| File | Key Symbols & Routes |
|---|---|
| `backend/app/routers/__init__.py` | Package marker for `app.routers`. |
| `backend/app/routers/dependencies.py` | `require_session` (cookie lookup -> 404 if missing/expired), `set_session_cookie` (`HttpOnly`, `SameSite=Lax`), `build_dataset_meta`. |
| `backend/app/routers/sessions.py` | `POST /api/sessions/upload` (`upload_file`), `POST /api/sessions/sample` (`load_sample_dataset`), `POST /api/sessions/current/sheet` (`switch_excel_sheet`), `DELETE /api/sessions/current` (`delete_current_session`), `POST /api/sessions/current/close` (`close_current_session`). |
| `backend/app/routers/dataset.py` | `GET /api/dataset` (`get_dataset_meta`), `GET /api/dataset/rows` (`get_dataset_rows`), `GET /api/dataset/column-values` (`get_column_distinct_values`), `GET /api/dataset/info` (`get_dataset_info`), `POST /api/dataset/undo` (`undo_step`), `POST /api/dataset/redo` (`redo_step`), `POST /api/dataset/reset` (`reset_dataset`). |
| `backend/app/routers/operations.py` | `POST /api/operations/preview` (`preview_operation`), `POST /api/operations/apply` (`apply_operation`), `POST /api/operations/quick-clean-all-sheets` (`quick_clean_all_sheets`). |
| `backend/app/routers/export.py` | `_collect_all_sheets_for_export`, `_cleanup_after_download`, `GET /api/export/summary` (`get_export_summary`), `GET /api/export/download` (`download_cleaned_dataset`). |
| `backend/app/routers/analytics.py` | `GET /api/analytics/visuals` (`get_visual_dashboard`), `POST /api/analytics/visuals` (`query_visual_dashboard`). |

#### `backend/app/services/`

| File | Key Symbols & Code |
|---|---|
| `backend/app/services/__init__.py` | Package marker for `app.services`. |
| `backend/app/services/file_validator.py` | `FileValidationError`, `EmptySheetError`, `sanitize_filename`, `detect_format_from_name`, `_check_duplicate_headers`, `_validate_excel_bytes`, `_decode_csv_bytes`, `_cell_to_safe_value`, `_finalize_excel_dataframe`, `_read_excel_rows_openpyxl`, `_read_excel_rows_xlrd`, `_read_excel_rows_pyxlsb`, `_load_excel_from_path`, `_detect_csv_delimiter`, `_check_row_lengths`, `_load_csv_from_bytes`, `validate_and_load_upload`, `reload_excel_sheet`. |
| `backend/app/services/session_store.py` | `SheetState`, `SessionState`, `infer_column_kind`, `build_column_schemas`, `SessionStore` (`create_session`, `get_session`, `commit_transformation`, `undo`, `redo`, `reset_to_original`, `has_sheet_loaded`, `switch_sheet`, `ensure_sheet_state`, `request_close`, `delete_session`, `cleanup_expired`), and singleton `session_store`. |
| `backend/app/services/cleaning_service.py` | `ExecutedOperation`, `_validate_selected_columns`, and `execute_operation` — dispatches all 17 operation IDs (`trim_whitespace`, `merge_columns`, `split_column`, `standardize_dates`, `format_currency`, `auto_fix`, `change_case`, `round_decimals`, `missing_values`, `remove_duplicates`, `find_replace`, `manage_columns`, `clean_headers`, `remove_empty`, `special_characters`, `filter_rows`, `quick_clean_all`) to `data_cleaner.cleaner` and attaches destructive confirmation flags. |
| `backend/app/services/diff_preview.py` | `serialize_scalar`, `query_dataframe_page` (filtering, global search, sorting, top/bottom/page slicing), `_changed_positions` (NumPy + serialized check), `_match_columns` (detects renames vs drop+add), and `build_preview_diff`. |
| `backend/app/services/export_service.py` | `sanitize_formula_value`, `prepare_safe_export_df`, `_write_excel_sheet` (frozen headers + auto column widths via `xlsxwriter`), and `write_export_artifact` (`.xlsx`, `.csv`, or `.zip`). |
| `backend/app/services/analytics_service.py` | `_ProfiledColumns`, `_profile_dataframe`, `_derive_revenue_measure`, `_build_slicer_options`, `_apply_filters`, `_build_kpi_chart`, `_build_line_chart`, `_build_category_bar_or_pie`, `_build_combo_chart`, `_build_grouped_bar_chart`, `_build_custom_kpi_item`, `_build_custom_chart`, and `build_visual_dashboard`. |

#### `backend/data_cleaner/`

| File | Key Symbols & Code |
|---|---|
| `backend/data_cleaner/__init__.py` | Package marker for `data_cleaner`. |
| `backend/data_cleaner/cleaner.py` | `OperationResult` and all core pandas cleaning functions: `trim_whitespace`, `merge_columns`, `split_column`, `translate_date_format`, `standardize_dates`, `format_currency`, `auto_fix_columns`, `change_text_case`, `round_numbers`, `handle_missing_values`, `remove_duplicates`, `find_and_replace`, `rename_column`, `drop_columns`, `clean_column_headers`, `remove_empty_rows_and_columns`, `clean_special_characters`, `filter_rows_by_condition`, `quick_clean_all`. |

#### `backend/tests/`

| File | Covered Tests |
|---|---|
| `backend/tests/__init__.py` | Package marker for `tests`. |
| `backend/tests/test_api_sessions.py` | `test_health_endpoint`, `test_upload_csv_and_multi_sheet_excel_switch`, `test_sample_data_and_session_isolation_and_delete`, `test_upload_error_cases`, `test_upload_xlsm_workbook_and_clean_export`, `test_xls_and_xlsb_validation_and_loader_helpers`. |
| `backend/tests/test_api_operations.py` | `test_preview_and_apply_all_17_operations`, `test_undo_redo_20_plus_steps_and_reset`. |
| `backend/tests/test_api_analytics.py` | `test_visual_dashboard_requires_session`, `test_visual_dashboard_generates_meaningful_charts_no_scatter`, `test_visual_dashboard_minimal_csv_no_filler_or_scatter`, `test_visual_dashboard_date_filter_and_chart_overrides`, `test_visual_dashboard_slicers_filter_rows`, `test_visual_dashboard_complicated_headers_guidance_and_custom_charts`, `test_visual_dashboard_custom_kpis_all_columns_and_aggregations`. |
| `backend/tests/test_api_security.py` | `test_rejects_disguised_binary_as_csv_and_bad_xlsx`, `test_preserves_leading_zeros_and_long_ids_on_load_and_export`, `test_formula_injection_prevented_in_csv_and_xlsx_exports`. |
| `backend/tests/test_e2e_workflow.py` | `test_e2e_excel_upload_clean_and_download_both`. |
| `backend/tests/test_regressions.py` | Regression tests covering ragged/delimiter CSVs, nullable Excel decimals, empty-sheet handling, rename previews, boolean slicers, city variant filtering, and `quick-clean-all-sheets`. |

---

### Frontend (`frontend/`)

| File | Language | Purpose & Code Summary |
|---|---|---|
| `frontend/package.json` | JSON | NPM dependencies and scripts (`dev`, `build`, `preview`, `typecheck`). |
| `frontend/index.html` | HTML | Single-page HTML shell mounting `#root` and loading `/src/main.tsx`. |
| `frontend/vite.config.ts` | TypeScript | Configures React plugin, `@` -> `./src` alias, dev port `5173`, `allowedHosts`, and `/api` proxy to `http://127.0.0.1:8000`. |
| `frontend/tsconfig.json` | JSON | Strict TypeScript config (`ES2020`, `react-jsx`, `@/*` path mapping). |
| `frontend/tailwind.config.ts` | TypeScript | Tailwind CSS config with `darkMode: "class"` and HSL CSS variable color tokens (`background`, `card`, `primary`, `secondary`, `muted`, `accent`, `destructive`, `border`, `ring`). |
| `frontend/postcss.config.js` | JavaScript | Enables `tailwindcss` and `autoprefixer` plugins. |

#### `frontend/src/` (Entry, API, Types, Hooks, Catalog, Utils)

| File | Language | Key Symbols & Code |
|---|---|---|
| `frontend/src/main.tsx` | TSX | Calls `ReactDOM.createRoot` to render `<App />` and imports `index.css`. |
| `frontend/src/App.tsx` | TSX | Configures `BrowserRouter` with lazy-loaded routes (`/`, `/workspace`, `/visual`, `/help`), `ToastProvider`, `useTheme`, and `pagehide` beacon (`navigator.sendBeacon("/api/sessions/current/close")`). |
| `frontend/src/index.css` | CSS | Defines Tailwind layers, light/dark HSL theme CSS variables, `overscroll-behavior: none` / `overflow-x: clip`, and `floatSlow` / `floatSlowAlt` keyframe animations. |
| `frontend/src/api/client.ts` | TypeScript | `ApiError`, `handleResponse`, `uploadDatasetFile` (XHR with upload progress), `loadSampleDataset`, `switchExcelSheet`, `deleteCurrentSession`, `fetchDatasetMeta`, `fetchDatasetRows`, `fetchColumnValues`, `fetchDatasetInfo`, `previewOperation`, `applyOperation`, `quickCleanAllSheets`, `undoDataset`, `redoDataset`, `resetDataset`, `fetchExportSummary`, `downloadExport`, `fetchVisualDashboard`. |
| `frontend/src/types/dataset.ts` | TypeScript | TypeScript interfaces mirroring backend Pydantic schemas (`ColumnSchema`, `DatasetMeta`, `DataRow`, `PreviewDiffResponse`, `ExportSummaryResponse`, `VisualDashboardResponse`, `VisualChart`, etc.). |
| `frontend/src/data/operationsCatalog.ts` | TypeScript | `OPERATIONS_CATALOG` metadata for all 17 operations (group, `shortDesc`, `helpText`, `columnMode`, `validKinds`, before/after examples). |
| `frontend/src/hooks/useTheme.ts` | TypeScript | `useTheme` hook persisting `light` / `dark` preference to `localStorage` (`dataclean_theme_mode`) and toggling `.dark` on `document.documentElement`. |
| `frontend/src/hooks/useKeyboardShortcuts.ts` | TypeScript | `useKeyboardShortcuts` hook binding `Ctrl/Cmd+K` (search operations), `Ctrl/Cmd+Z` (Undo), and `Ctrl/Cmd+Shift+Z` (Redo). |
| `frontend/src/lib/utils.ts` | TypeScript | `cn` helper combining `clsx` and `tailwind-merge`. |

#### `frontend/src/pages/`

| File | Key Symbols & Code |
|---|---|
| `frontend/src/pages/LandingPage.tsx` | Marketing & quick-start home page (`Overview`, `How It Works`, `Multi-Page Excel Support`, `Interactive 1-Operation Demo`, `Quick Clean All`, `17 Built-in Operations` modal, `Visuals` preview, `About`, `FAQ` + `BusinessInsightsCard`), plus direct actions for Upload, 1-Click Quick Clean, 1-Click Visuals, and Try Demo Data. |
| `frontend/src/pages/WorkspacePage.tsx` | Main 3-panel data cleaning workspace with resizable left/right panels (clamped to viewport width), `TopBar`, `OperationsSidebar`, `TableToolbar`, virtualized `DataTable`, `HistoryDrawer`, `OperationPanel`, mobile drawers, `GuidedTour`, and `Upload`/`Info`/`Export`/`Confirm` modals. |
| `frontend/src/pages/VisualPage.tsx` | Visual Analytics dashboard (`ChartBody` with dynamic multi-color `CHART_COLORS` across `line`, `combo`, `bar`, `horizontal_bar`, `pie`, `donut`, `grouped_bar`), `AutoSlicerControl`, Date Filter, KPI cards, PNG export (`downloadChartsImage` + `finishPicture` with `0.8%` soft blur), and `BusinessInsightsCard` (custom chart builder block is currently commented out). |
| `frontend/src/pages/HelpPage.tsx` | 3-step user guide (`SIMPLE_STEPS`), keyboard shortcut summary, and creator/skills contact card. |

#### `frontend/src/components/`

| Folder / File | Key Symbols & Code |
|---|---|
| `layout/TopBar.tsx` | Sticky workspace header with file badge, multi-sheet `<select>`, Undo/Redo/Reset/Info buttons, icon-only New File and Delete Data buttons, Export, Visual, Help, and `ThemeSwitcher`. |
| `layout/OperationsSidebar.tsx` | Left sidebar with Quick Clean shortcut, live operation search input (`Ctrl+K`), and grouped list of the 17 cleaning operations. |
| `layout/HistoryDrawer.tsx` | Collapsible bottom panel listing applied `HistoryEntry` steps with Undo Last and Reset All controls. |
| `workspace/UploadModal.tsx` | Drag-and-drop / file-picker modal accepting `.xlsx`, `.xlsm`, `.xls`, `.xlsb`, `.csv` up to 25 MB with upload progress bar and `demo_data.xlsx` quick load. |
| `workspace/TableToolbar.tsx` | Global search input, Top/Bottom row jump, clear column filters button, page-size selector, editable page-number controls, and preview status banner. |
| `workspace/DataTable.tsx` | `@tanstack/react-table` + `@tanstack/react-virtual` grid with sticky sortable headers, per-column `ColumnFilterPopover`, `<missing>` badges, and green before/after diff highlighting. |
| `workspace/OperationPanel.tsx` | Full-scroll right configuration panel rendering operation description, `ColumnPicker`, dynamic parameter forms for each of the 17 operations, `Quick Clean all sheets` button, and Preview/Apply footer. |
| `workspace/ColumnPicker.tsx` | Searchable column checklist supporting `single`, `multi`, `min2` (ordered), and `optional_multi` selection modes with type filtering (`validKinds`). |
| `workspace/DatasetInfoModal.tsx` | Modal displaying row/column/missing totals, per-column dtype & unique counts, and first 5 sample rows. |
| `workspace/ExportModal.tsx` | Modal showing before/after summary, multi-sheet preservation info, applied steps list, `.xlsx` / `.csv` / `.zip` format picker, and delete-after-download toggle. |
| `workspace/ConfirmDialog.tsx` | Destructive-action confirmation dialog used before deleting rows/columns or running Quick Clean across all sheets. |
| `workspace/GuidedTour.tsx` | First-visit 4-step modal tour (`dataclean_tour_seen_v1` in `localStorage`). |
| `landing/LandingBackgroundScene.tsx` | Decorative blurred SVG 3D bar, ribbon trend, and donut background illustrations for the Home page. |
| `landing/Dashboard3DPreview.tsx` | Interactive 3D-styled mini dashboard preview on the Home page with region filter pills (`All`, `Mumbai`, `New York`, `London`), KPI cards, 3D bars, and 3D pie chart. |
| `ui/primitives.tsx` | Reusable `Button`, `Badge`, `Card`, `Input`, `Select`, and Radix-based `Modal` components. |
| `ui/ThemeSwitcher.tsx` | Light / Dark theme toggle group. |
| `ui/ToastProvider.tsx` | React context (`useToast`) and auto-dismissing toast notification stack (`success`, `error`, `info`). |
| `ui/BusinessInsightsCard.tsx` | Shared promo & contact card shown at the bottom of the Visual page (on screen + PNG capture) and inside the Home page Q&A section. |

---

## REST API Endpoints

| Method & Path | Router | Description |
|---|---|---|
| `GET /api/health` | `main.py` | Health status and configured upload/row/undo limits |
| `POST /api/sessions/upload` | `sessions.py` | Upload & validate `.xlsx`, `.xlsm`, `.xls`, `.xlsb`, or `.csv` |
| `POST /api/sessions/sample` | `sessions.py` | Load `demo_data.xlsx` into an isolated session |
| `POST /api/sessions/current/sheet` | `sessions.py` | Switch active Excel worksheet (preserving per-sheet edits) |
| `DELETE /api/sessions/current` | `sessions.py` | Delete current session and temp files immediately |
| `POST /api/sessions/current/close` | `sessions.py` | Tab-close beacon triggering `CLOSE_GRACE_SECONDS` cleanup |
| `GET /api/dataset` | `dataset.py` | Active sheet metadata, column schemas, and undo/redo counts |
| `GET /api/dataset/rows` | `dataset.py` | Server-side paginated, filtered, searched, and sorted rows |
| `GET /api/dataset/column-values` | `dataset.py` | Distinct cell values and counts for header filter dropdowns |
| `GET /api/dataset/info` | `dataset.py` | Column profile details and 5 sample rows |
| `POST /api/dataset/undo` | `dataset.py` | Undo last step on the active sheet (up to 25 steps) |
| `POST /api/dataset/redo` | `dataset.py` | Redo previously undone step on the active sheet |
| `POST /api/dataset/reset` | `dataset.py` | Restore active sheet to original uploaded data |
| `POST /api/operations/preview` | `operations.py` | Dry-run cleaning operation and return cell diff highlights |
| `POST /api/operations/apply` | `operations.py` | Commit cleaning operation to the active sheet |
| `POST /api/operations/quick-clean-all-sheets` | `operations.py` | Run Quick Clean across every worksheet in an Excel workbook |
| `GET /api/export/summary` | `export.py` | Before/after counts, applied steps, and output filenames |
| `GET /api/export/download` | `export.py` | Download cleaned `.xlsx` (all sheets), `.csv`, or `.zip` |
| `GET /api/analytics/visuals` | `analytics.py` | Generate default KPIs, charts, date ranges, and slicers |
| `POST /api/analytics/visuals` | `analytics.py` | Recompute visuals with date filter, slicers, and overrides |

---

## Running the App

> **Publishing online:** see [DEPLOY_ORACLE.md](DEPLOY_ORACLE.md) for a step-by-step guide to hosting the app on an Oracle Cloud Always Free server, with your own domain and free HTTPS. The server config files are in `deploy/oracle/`.

### One-Click Start (Windows)

**Prerequisite:** [Python 3.10+](https://www.python.org/downloads/) with **"Add python.exe to PATH"** checked. Node.js is **not** needed when `frontend/dist` is present.

1. Double-click `start.bat` in the repository root.
2. On first run it creates `backend\.venv` and installs `backend\requirements.txt`.
3. Open **http://127.0.0.1:8000** (opens automatically after 3 seconds).

### Manual Production Start

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1    # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
cd ..
python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
```

### Live-Reload Developer Mode

Terminal 1 (Backend):
```powershell
cd backend
.\.venv\Scripts\Activate.ps1
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Terminal 2 (Frontend, requires Node.js 18+):
```powershell
cd frontend
npm install
npm run dev
```

Open **http://127.0.0.1:5173** (proxies `/api` to port `8000`). After editing frontend code, run `npm run build` inside `frontend/` so `frontend/dist` is updated for `start.bat`.

### Running Automated Tests

```powershell
cd backend
.\.venv\Scripts\Activate.ps1
pip install -r requirements-dev.txt
python -m pytest
```

---

## Environment Settings

All environment variables are optional and read in `backend/app/config.py`:

| Variable | Default | Description |
|---|---|---|
| `MAX_UPLOAD_MB` | `25` | Maximum upload file size (MB) |
| `MAX_ROWS` | `250000` | Maximum rows per CSV or Excel worksheet |
| `MAX_COLS` | `500` | Maximum columns per CSV or Excel worksheet |
| `MAX_UNDO_STEPS` | `25` | Maximum undo/redo history depth per sheet |
| `SESSION_TTL_SECONDS` | `3600` | Idle session expiration (seconds) |
| `CLOSE_GRACE_SECONDS` | `30` | Grace period after tab `pagehide` beacon before wiping session |
| `CLEANUP_INTERVAL_SECONDS` | `60` | Background session reaper interval (seconds) |
| `ALLOWED_ORIGINS` | `http://localhost:5173,...` | Comma-separated CORS origins |
| `DATACLEAN_TMP_DIR` | System temp (`dataclean_studio_sessions`) | Directory for temporary uploaded and exported files |

> Keep `--workers 1` when running Uvicorn because active `SessionStore` data is held in process memory.
