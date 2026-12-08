"""Sandbox Observability Bridge.

Exposes real Kubernetes sandbox pod metrics as Prometheus gauges so that the
existing Prometheus scrape config (targeting backend:8000/metrics) automatically
picks up per-namespace workload data.

Gauges registered here are updated whenever the backend is asked for sandbox
pod status (via the WebSocket stream endpoint, or the REST health endpoint).
They are removed when the sandbox is torn down.

Metrics exposed (all labelled with 'namespace' and 'pod'):
  sandbox_pod_ready           gauge  1=ready 0=not-ready
  sandbox_pod_restarts_total  gauge  restart count
  sandbox_pod_cpu_millicores  gauge  millicores from kubectl top
  sandbox_pod_memory_mib      gauge  MiB from kubectl top

Cluster-level (labelled with 'namespace'):
  sandbox_pods_total          gauge  total pod count
  sandbox_pods_ready          gauge  ready pod count
"""
import logging
import threading
from typing import Dict, List, Any

logger = logging.getLogger("kubesight.sandbox_metrics")

# Try to import prometheus_client — it is in requirements.txt so should always exist
try:
    from prometheus_client import Gauge, REGISTRY, CollectorRegistry
    _PROM_AVAILABLE = True
except ImportError:  # pragma: no cover
    _PROM_AVAILABLE = False
    logger.warning("prometheus_client not available — sandbox metrics will not be exposed")


if _PROM_AVAILABLE:
    # Use a shared gauge approach with label-based tracking.
    # Each metric has a 'namespace' + 'pod' label (or just 'namespace' for totals).
    _pod_ready = Gauge(
        "sandbox_pod_ready",
        "1 if the sandbox pod is Ready, 0 otherwise",
        ["namespace", "pod"],
    )
    _pod_restarts = Gauge(
        "sandbox_pod_restarts_total",
        "Total restart count for a sandbox pod",
        ["namespace", "pod"],
    )
    _pod_cpu = Gauge(
        "sandbox_pod_cpu_millicores",
        "CPU usage of a sandbox pod in millicores (from kubectl top)",
        ["namespace", "pod"],
    )
    _pod_mem = Gauge(
        "sandbox_pod_memory_mib",
        "Memory usage of a sandbox pod in MiB (from kubectl top)",
        ["namespace", "pod"],
    )
    _ns_pods_total = Gauge(
        "sandbox_pods_total",
        "Total pods in a sandbox namespace",
        ["namespace"],
    )
    _ns_pods_ready = Gauge(
        "sandbox_pods_ready",
        "Ready pods in a sandbox namespace",
        ["namespace"],
    )
else:
    # Stubs so callers don't have to check
    class _NoOpGauge:
        def labels(self, **_): return self
        def set(self, _): pass
        def remove(self, *_): pass

    _pod_ready = _NoOpGauge()       # type: ignore
    _pod_restarts = _NoOpGauge()    # type: ignore
    _pod_cpu = _NoOpGauge()         # type: ignore
    _pod_mem = _NoOpGauge()         # type: ignore
    _ns_pods_total = _NoOpGauge()   # type: ignore
    _ns_pods_ready = _NoOpGauge()   # type: ignore


# Track which (namespace, pod) label sets we have set so we can remove them on teardown
_active_labels: Dict[str, set] = {}  # namespace -> set of pod names
_lock = threading.Lock()


def update_sandbox_metrics(
    namespace: str,
    pods: List[Dict[str, Any]],
    resource_usage: Dict[str, Any],
) -> None:
    """Update Prometheus gauges from live kubectl data.

    Called by the WebSocket pods stream and the REST health endpoint.
    Safe to call from any thread.
    """
    if not _PROM_AVAILABLE:
        return

    with _lock:
        if namespace not in _active_labels:
            _active_labels[namespace] = set()
        seen_pods = set()

        # Per-pod gauges
        for pod in pods:
            pod_name = pod.get("name", "unknown")
            seen_pods.add(pod_name)
            _active_labels[namespace].add(pod_name)

            _pod_ready.labels(namespace=namespace, pod=pod_name).set(
                1 if pod.get("ready") else 0
            )
            _pod_restarts.labels(namespace=namespace, pod=pod_name).set(
                pod.get("restarts", 0)
            )

        # Per-pod resource usage from kubectl top
        for pm in resource_usage.get("pod_metrics", []):
            pod_name = pm.get("pod", "unknown")
            seen_pods.add(pod_name)
            _active_labels[namespace].add(pod_name)

            _pod_cpu.labels(namespace=namespace, pod=pod_name).set(
                pm.get("cpu_millicores", 0)
            )
            _pod_mem.labels(namespace=namespace, pod=pod_name).set(
                pm.get("memory_mib", 0)
            )

        # Namespace-level totals
        ready_count = sum(1 for p in pods if p.get("ready"))
        _ns_pods_total.labels(namespace=namespace).set(len(pods))
        _ns_pods_ready.labels(namespace=namespace).set(ready_count)


def teardown_sandbox_metrics(namespace: str) -> None:
    """Remove all Prometheus gauge label sets for a namespace when the sandbox is destroyed.

    This prevents stale metrics from accumulating across sandbox runs.
    """
    if not _PROM_AVAILABLE:
        return

    with _lock:
        pod_names = _active_labels.pop(namespace, set())

    for pod_name in pod_names:
        try:
            _pod_ready.remove(namespace, pod_name)
        except Exception:
            pass
        try:
            _pod_restarts.remove(namespace, pod_name)
        except Exception:
            pass
        try:
            _pod_cpu.remove(namespace, pod_name)
        except Exception:
            pass
        try:
            _pod_mem.remove(namespace, pod_name)
        except Exception:
            pass

    try:
        _ns_pods_total.remove(namespace)
    except Exception:
        pass
    try:
        _ns_pods_ready.remove(namespace)
    except Exception:
        pass

    logger.info("Cleaned up Prometheus metrics for sandbox: %s", namespace)


def list_active_sandboxes() -> List[str]:
    """Returns the list of sandboxes currently tracked in Prometheus."""
    with _lock:
        return list(_active_labels.keys())
