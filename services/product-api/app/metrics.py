import time
from typing import Callable
from fastapi import Request, Response
from starlette.middleware.base import BaseHTTPMiddleware
from prometheus_client import (
    Counter,
    Histogram,
    Gauge,
    generate_latest,
    CONTENT_TYPE_LATEST,
    CollectorRegistry,
    REGISTRY,
)

# Shared or custom registry
registry = REGISTRY

# Request metrics
REQUEST_COUNT = Counter(
    "http_requests_total",
    "Total HTTP requests received",
    ["service", "method", "endpoint", "status"],
    registry=registry,
)

REQUEST_LATENCY = Histogram(
    "http_request_duration_seconds",
    "HTTP request latency in seconds",
    ["service", "method", "endpoint"],
    buckets=[0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0, 10.0],
    registry=registry,
)

# Workload levers metrics
ACTIVE_CPU_WORKERS = Gauge(
    "workload_cpu_active_tasks",
    "Current active simulated CPU workload worker tasks",
    ["service"],
    registry=registry,
)

ALLOCATED_MEMORY_BYTES = Gauge(
    "workload_memory_allocated_bytes",
    "Current simulated memory allocated in bytes",
    ["service"],
    registry=registry,
)

CATALOG_PRODUCTS_TOTAL = Gauge(
    "product_catalog_total",
    "Total number of active products in catalog",
    ["service"],
    registry=registry,
)


class PrometheusMiddleware(BaseHTTPMiddleware):
    def __init__(self, app, service_name: str = "product-api"):
        super().__init__(app)
        self.service_name = service_name

    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        # Do not record metrics for the /metrics scraper itself to avoid recursion
        if request.url.path == "/metrics":
            return await call_next(request)

        start_time = time.perf_counter()
        status_code = 500
        try:
            response = await call_next(request)
            status_code = response.status_code
            return response
        finally:
            duration = time.perf_counter() - start_time
            endpoint = request.url.path
            method = request.method
            REQUEST_COUNT.labels(
                service=self.service_name,
                method=method,
                endpoint=endpoint,
                status=str(status_code),
            ).inc()
            REQUEST_LATENCY.labels(
                service=self.service_name,
                method=method,
                endpoint=endpoint,
            ).observe(duration)


def get_metrics_response() -> Response:
    """Returns formatted Prometheus metric output."""
    return Response(content=generate_latest(registry), media_type=CONTENT_TYPE_LATEST)
