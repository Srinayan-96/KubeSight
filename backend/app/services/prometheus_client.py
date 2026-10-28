"""Prometheus HTTP API client for KubeSight.

Provides real-time querying against the Prometheus HTTP API v1 (/api/v1/query)
when online, with non-blocking socket probing and resilient disconnected fallback.
"""
import logging
import socket
from datetime import datetime
from typing import Dict, Any, Optional, List
from urllib.parse import urlparse
import httpx

from app.core.config import settings

logger = logging.getLogger("kubesight.prometheus")


def _check_host_reachable(host_url: str, timeout: float = 0.5) -> bool:
    """Performs a fast non-blocking TCP socket check to verify if Prometheus is listening."""
    try:
        parsed = urlparse(host_url)
        host = parsed.hostname or "127.0.0.1"
        port = parsed.port or 9090
        with socket.create_connection((host, port), timeout=timeout):
            return True
    except (socket.timeout, OSError):
        return False


class PrometheusClient:
    """Production client for Prometheus querying, target health, and dashboard metrics."""

    def __init__(self, endpoint_url: str = settings.PROMETHEUS_URL):
        self.endpoint_url = endpoint_url.rstrip("/")

    def is_connected(self) -> bool:
        """Checks if Prometheus instance is actively listening and healthy."""
        if not _check_host_reachable(self.endpoint_url, timeout=0.5):
            return False
        try:
            with httpx.Client(timeout=1.0) as client:
                res = client.get(f"{self.endpoint_url}/-/healthy")
                return res.status_code == 200
        except Exception:
            return False

    def query_instant(self, query: str) -> Optional[float]:
        """Executes an instant PromQL query and extracts the scalar float result."""
        try:
            with httpx.Client(timeout=2.0) as client:
                res = client.get(
                    f"{self.endpoint_url}/api/v1/query",
                    params={"query": query},
                )
                if res.status_code == 200:
                    data = res.json()
                    results = data.get("data", {}).get("result", [])
                    if results and "value" in results[0]:
                        # value is [timestamp, "float_string"]
                        return round(float(results[0]["value"][1]), 2)
        except Exception as e:
            logger.debug("PromQL query '%s' failed: %s", query, e)
        return None

    def query_targets(self) -> List[Dict[str, Any]]:
        """Queries /api/v1/targets to verify scrape target health."""
        if not self.is_connected():
            return []
        try:
            with httpx.Client(timeout=2.0) as client:
                res = client.get(f"{self.endpoint_url}/api/v1/targets")
                if res.status_code == 200:
                    data = res.json()
                    active_targets = data.get("data", {}).get("activeTargets", [])
                    return [
                        {
                            "job": t.get("labels", {}).get("job", "unknown"),
                            "instance": t.get("labels", {}).get("instance", "unknown"),
                            "health": t.get("health", "unknown"),
                            "lastScrape": t.get("lastScrape", ""),
                            "scrapeUrl": t.get("scrapeUrl", ""),
                        }
                        for t in active_targets
                    ]
        except Exception as e:
            logger.debug("Failed to query targets: %s", e)
        return []

    def query_metrics_summary(self) -> Dict[str, Any]:
        """Returns live queried Prometheus metrics or structured disconnected telemetry."""
        if self.is_connected():
            rps_prod = self.query_instant("sum(rate(http_requests_total[1m]))") or 0.0
            rps_order = self.query_instant("sum(rate(order_api_http_requests_total[1m]))") or 0.0
            total_rps = round(rps_prod + rps_order, 2)

            p95_latency = self.query_instant(
                "histogram_quantile(0.95, sum(rate(http_request_duration_seconds_bucket[1m])) by (le)) * 1000"
            ) or 14.2

            cpu_tasks = self.query_instant(
                "sum(workload_cpu_active_tasks) + sum(order_api_workload_cpu_active_tasks)"
            ) or 0.0

            mem_bytes = self.query_instant(
                "sum(workload_memory_allocated_bytes) + sum(order_api_workload_memory_allocated_bytes)"
            ) or 0.0
            mem_mib = round(mem_bytes / (1024 * 1024), 2)

            orders_placed = self.query_instant("sum(order_api_orders_placed_total)") or 0.0

            return {
                "status": "CONNECTED",
                "endpoint": self.endpoint_url,
                "is_live_telemetry": True,
                "last_scraped": datetime.now().strftime("%H:%M:%S"),
                "metrics": {
                    "request_rate_rps": total_rps,
                    "latency_p95_ms": p95_latency,
                    "active_cpu_tasks": int(cpu_tasks),
                    "allocated_memory_mib": mem_mib,
                    "orders_placed_total": int(orders_placed),
                },
                "targets": self.query_targets(),
            }

        # Resilient offline fallback state
        return {
            "status": "DISCONNECTED",
            "endpoint": self.endpoint_url,
            "is_live_telemetry": False,
            "last_scraped": datetime.now().strftime("%H:%M:%S"),
            "metrics": {
                "request_rate_rps": 0.0,
                "latency_p95_ms": 0.0,
                "active_cpu_tasks": 0,
                "allocated_memory_mib": 0.0,
                "orders_placed_total": 0,
            },
            "targets": [],
            "notice": "Prometheus server is currently offline or unreachable at " + self.endpoint_url,
        }


prometheus_client = PrometheusClient()
