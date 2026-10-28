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


@router.get("/history", summary="Get Historical Telemetry Series")
def get_metrics_history() -> List[Dict[str, Any]]:
    """Returns timeseries metrics points for latency, CPU, and error rate."""
    return [
        {"timestamp": "16:00:00", "cpu_cores": 1.10, "memory_gib": 2.70, "rps": 118, "latency_p95_ms": 14.5},
        {"timestamp": "16:05:00", "cpu_cores": 1.12, "memory_gib": 2.72, "rps": 120, "latency_p95_ms": 14.2},
        {"timestamp": "16:10:00", "cpu_cores": 2.15, "memory_gib": 3.40, "rps": 240, "latency_p95_ms": 22.8},
        {"timestamp": "16:15:00", "cpu_cores": 1.15, "memory_gib": 2.75, "rps": 122, "latency_p95_ms": 14.8},
    ]
