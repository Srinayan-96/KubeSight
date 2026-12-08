"""Observability REST endpoints for sandbox health, Prometheus status, and Grafana links.

Endpoints:
  GET /api/v1/observability/sandbox/{namespace}/health
      Returns live pod counts, resource usage, Prometheus connection status,
      Grafana dashboard URL scoped to the sandbox, and active scrape targets.

  GET /api/v1/observability/status
      Returns overall Prometheus + Grafana connectivity and active sandbox count.
"""
import subprocess
import json
from typing import Dict, Any

from fastapi import APIRouter
from app.services.prometheus_client import prometheus_client
from app.services.dynamic_sandbox import DynamicSandboxManager
from app.services.sandbox_metrics import list_active_sandboxes
from app.core.config import settings

router = APIRouter()


@router.get("/sandbox/{namespace}/health", summary="Sandbox Observability Health")
def get_sandbox_health(namespace: str) -> Dict[str, Any]:
    """Returns live pod state, kubectl-top resource usage, Prometheus status, and Grafana link.

    The Grafana URL includes a pre-built var-namespace filter so the provisioned
    sandbox dashboard opens scoped to this specific sandbox namespace.
    """
    # Namespace guard
    if not namespace.startswith("sandbox-"):
        return {"error": "Only sandbox-* namespaces are supported"}

    # Live pod state
    pods = DynamicSandboxManager.get_sandbox_pods(namespace)
    resources = DynamicSandboxManager.get_pod_resource_usage(namespace)

    ready_count = sum(1 for p in pods if p.get("ready"))
    total_count = len(pods)

    crash_pods   = [p["name"] for p in pods if p.get("phase") in ("CrashLoopBackOff", "OOMKilled", "Error")]
    pending_pods = [p["name"] for p in pods if p.get("phase") == "Pending"]
    running_pods = [p["name"] for p in pods if p.get("ready")]

    overall_health = (
        "critical" if crash_pods
        else "degraded" if pending_pods or ready_count < total_count
        else "healthy" if total_count > 0
        else "empty"
    )

    # Prometheus connectivity and sandbox-scoped PromQL results
    prom_connected = prometheus_client.is_connected()
    prom_metrics: Dict[str, Any] = {}

    if prom_connected:
        # Query sandbox-specific gauges (populated by sandbox_metrics.update_sandbox_metrics)
        cpu_total = prometheus_client.query_instant(
            f'sum(sandbox_pod_cpu_millicores{{namespace="{namespace}"}})'
        )
        mem_total = prometheus_client.query_instant(
            f'sum(sandbox_pod_memory_mib{{namespace="{namespace}"}})'
        )
        restarts_total = prometheus_client.query_instant(
            f'sum(sandbox_pod_restarts_total{{namespace="{namespace}"}})'
        )
        pods_ready = prometheus_client.query_instant(
            f'sandbox_pods_ready{{namespace="{namespace}"}}'
        )
        prom_metrics = {
            "cpu_millicores":    cpu_total,
            "memory_mib":        mem_total,
            "restarts_total":    restarts_total,
            "pods_ready":        pods_ready,
            "source":            "prometheus",
        }
    else:
        # Fall back to kubectl top data already fetched above
        prom_metrics = {
            "cpu_millicores": resources.get("total_cpu_m", 0),
            "memory_mib":     resources.get("total_mem_mib", 0),
            "restarts_total": sum(p.get("restarts", 0) for p in pods),
            "pods_ready":     ready_count,
            "source":         "kubectl-top",
        }

    # Grafana URL scoped to sandbox namespace
    # Uses Grafana's URL variable syntax: ?var-namespace=sandbox-xxx
    grafana_base = settings.GRAFANA_URL.rstrip("/")
    grafana_dashboard_url = (
        f"{grafana_base}/d/sandbox-workload/sandbox-workload-metrics"
        f"?orgId=1&var-namespace={namespace}&refresh=5s"
    )

    # Service list for the namespace
    services = _get_namespace_services(namespace)

    return {
        "namespace":          namespace,
        "overall_health":     overall_health,
        "pods": {
            "total":   total_count,
            "ready":   ready_count,
            "running": running_pods,
            "pending": pending_pods,
            "crashed": crash_pods,
        },
        "resources":          prom_metrics,
        "pod_detail":         pods,
        "services":           services,
        "observability": {
            "prometheus": {
                "connected":  prom_connected,
                "url":        settings.PROMETHEUS_URL,
                "scrape_job": "kubesight-backend",
                "note":       "Sandbox gauges are exposed via /metrics on the backend and scraped by Prometheus.",
            },
            "grafana": {
                "url":           grafana_base,
                "dashboard_url": grafana_dashboard_url,
                "connected":     _check_grafana(grafana_base),
                "note":          "Dashboard 'Sandbox Workload Metrics' auto-provisions with namespace variable.",
            },
        },
        "active_tracked_sandboxes": list_active_sandboxes(),
    }


@router.get("/status", summary="Overall Observability Stack Status")
def get_observability_status() -> Dict[str, Any]:
    """Returns Prometheus + Grafana connectivity and the list of active tracked sandboxes."""
    grafana_base = settings.GRAFANA_URL.rstrip("/")
    return {
        "prometheus": {
            "connected": prometheus_client.is_connected(),
            "url":       settings.PROMETHEUS_URL,
        },
        "grafana": {
            "connected": _check_grafana(grafana_base),
            "url":       grafana_base,
        },
        "active_sandboxes": list_active_sandboxes(),
        "metrics_endpoint": "/metrics",
    }


# ─── Helpers ─────────────────────────────────────────────────────────────────

def _get_namespace_services(namespace: str) -> list:
    try:
        res = subprocess.run(
            ["kubectl", "get", "svc", "-n", namespace, "-o", "json"],
            capture_output=True, text=True, timeout=5,
        )
        if res.returncode != 0:
            return []
        data = json.loads(res.stdout)
        return [
            {
                "name": svc["metadata"]["name"],
                "type": svc["spec"].get("type", "ClusterIP"),
                "ports": [
                    {"port": p.get("port"), "target_port": p.get("targetPort")}
                    for p in svc["spec"].get("ports", [])
                ],
            }
            for svc in data.get("items", [])
        ]
    except Exception:
        return []


def _check_grafana(base_url: str) -> bool:
    try:
        import httpx
        with httpx.Client(timeout=1.5) as client:
            res = client.get(f"{base_url}/api/health")
            return res.status_code == 200
    except Exception:
        return False
