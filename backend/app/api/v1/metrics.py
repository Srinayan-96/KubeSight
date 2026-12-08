"""Metrics API endpoints for summary, timeseries telemetry, and scraper targets."""
from typing import Dict, Any, List
from fastapi import APIRouter
from app.services.prometheus_client import prometheus_client

router = APIRouter()


@router.get("/summary", summary="Get Observability Metrics Summary")
def get_metrics_summary() -> Dict[str, Any]:
    """Returns aggregated Prometheus metrics when connected, or structured offline telemetry."""
    return prometheus_client.query_metrics_summary()


@router.get("/targets", summary="Get Prometheus Scrape Targets")
def get_metrics_targets() -> List[Dict[str, Any]]:
    """Returns active Prometheus scrape targets and their health status."""
    return prometheus_client.query_targets()
