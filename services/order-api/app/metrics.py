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

registry = REGISTRY

# Request metrics
REQUEST_COUNT = Counter(
    "order_api_http_requests_total",
    "Total HTTP requests received by Order API",
    ["service", "method", "endpoint", "status"],
    registry=registry,
)

REQUEST_LATENCY = Histogram(
    "order_api_http_request_duration_seconds",
    "HTTP request latency in seconds for Order API",
    ["service", "method", "endpoint"],
    buckets=[0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0, 10.0],
    registry=registry,
)

# Order business metrics
ORDERS_PLACED_TOTAL = Counter(
    "order_api_orders_placed_total",
    "Total orders successfully created",
    ["service", "status"],
    registry=registry,
)

ORDER_REVENUE_TOTAL = Counter(
    "order_api_revenue_usd_total",
    "Total revenue from placed orders in USD",
    ["service"],
    registry=registry,
)

# Workload levers metrics
ACTIVE_CPU_WORKERS = Gauge(
    "order_api_workload_cpu_active_tasks",
    "Current active simulated CPU workload worker tasks",
    ["service"],
    registry=registry,
)

ALLOCATED_MEMORY_BYTES = Gauge(
    "order_api_workload_memory_allocated_bytes",
    "Current simulated memory allocated in bytes",
    ["service"],
    registry=registry,
)


class PrometheusMiddleware(BaseHTTPMiddleware):
    def __init__(self, app, service_name: str = "order-api"):
        super().__init__(app)
        self.service_name = service_name

    async def dispatch(self, request: Request, call_next: Callable) -> Response:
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
