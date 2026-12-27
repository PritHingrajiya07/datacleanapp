"""Deterministic Visual Analytics dashboard endpoints (Date filter, Slicers, Custom Charts)."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Request

from app.models.schemas import VisualDashboardResponse, VisualQueryRequest
from app.routers.dependencies import require_session
from app.services.analytics_service import build_visual_dashboard


router = APIRouter(prefix="/api/analytics", tags=["analytics"])


@router.get("/visuals", response_model=VisualDashboardResponse)
def get_visual_dashboard(request: Request) -> VisualDashboardResponse:
    """Compute meaningful deterministic charts and KPI cards from the active dataset."""
    state = require_session(request)
    try:
        return build_visual_dashboard(state.current_df, state.filename)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/visuals", response_model=VisualDashboardResponse)
def query_visual_dashboard(payload: VisualQueryRequest, request: Request) -> VisualDashboardResponse:
    """Recompute visuals with Date filter, column Slicers, chart overrides, and custom charts."""
    state = require_session(request)
    try:
        return build_visual_dashboard(
            state.current_df,
            state.filename,
            date_filter=payload.date_filter,
            slicers=payload.slicers,
            chart_overrides=payload.chart_overrides,
            custom_charts=payload.custom_charts,
            custom_kpis=payload.custom_kpis,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
