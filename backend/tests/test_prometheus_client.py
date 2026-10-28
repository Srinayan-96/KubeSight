from unittest.mock import MagicMock, patch
from fastapi.testclient import TestClient
from app.main import app
from app.services.prometheus_client import PrometheusClient

client = TestClient(app)


def test_prometheus_client_offline_summary():
    """Verify clean offline fallback when Prometheus server is unreachable."""
    prom = PrometheusClient(endpoint_url="http://127.0.0.1:9090")
    with patch.object(prom, "is_connected", return_value=False):
        summary = prom.query_metrics_summary()
        assert summary["status"] == "DISCONNECTED"
        assert summary["is_live_telemetry"] is False
        assert summary["metrics"]["request_rate_rps"] == 0.0
        assert "offline or unreachable" in summary["notice"]


def test_prometheus_client_live_mocked_summary():
    """Verify live PromQL query aggregation when Prometheus is connected."""
    prom = PrometheusClient(endpoint_url="http://127.0.0.1:9090")
    
    def mock_query(expr: str):
        if "order_api_http_requests_total" in expr:
            return 35.0
        elif "http_requests_total" in expr:
            return 85.0
        elif "duration_seconds" in expr:
            return 12.5
        elif "workload_cpu" in expr:
            return 2.0
        elif "workload_memory" in expr:
            return 10485760.0  # 10 MiB in bytes
        elif "orders_placed" in expr:
            return 14.0
        return 0.0

    with patch.object(prom, "is_connected", return_value=True):
        with patch.object(prom, "query_instant", side_effect=mock_query):
            with patch.object(prom, "query_targets", return_value=[{"job": "product-api", "health": "UP"}]):
                summary = prom.query_metrics_summary()
                assert summary["status"] == "CONNECTED"
                assert summary["is_live_telemetry"] is True
                assert summary["metrics"]["request_rate_rps"] == 120.0  # 85 + 35
                assert summary["metrics"]["latency_p95_ms"] == 12.5
                assert summary["metrics"]["active_cpu_tasks"] == 2
                assert summary["metrics"]["allocated_memory_mib"] == 10.0
                assert summary["metrics"]["orders_placed_total"] == 14
                assert len(summary["targets"]) == 1
                assert summary["targets"][0]["health"] == "UP"


def test_prometheus_client_query_targets_live():
    """Verify parsing of active scrape targets."""
    prom = PrometheusClient(endpoint_url="http://127.0.0.1:9090")
    mock_response = MagicMock()
    mock_response.status_code = 200
    mock_response.json.return_value = {
        "status": "success",
        "data": {
            "activeTargets": [
                {
                    "labels": {"job": "product-api", "instance": "127.0.0.1:8001"},
                    "health": "up",
                    "lastScrape": "2026-10-28T20:00:00Z",
                    "scrapeUrl": "http://127.0.0.1:8001/metrics",
                },
                {
                    "labels": {"job": "order-api", "instance": "127.0.0.1:8002"},
                    "health": "up",
                    "lastScrape": "2026-10-28T20:00:00Z",
                    "scrapeUrl": "http://127.0.0.1:8002/metrics",
                },
            ]
        },
    }

    with patch.object(prom, "is_connected", return_value=True):
        with patch("httpx.Client.get", return_value=mock_response):
            targets = prom.query_targets()
            assert len(targets) == 2
            jobs = [t["job"] for t in targets]
            assert "product-api" in jobs
            assert "order-api" in jobs


def test_api_metrics_summary_endpoint():
    """Verify /api/v1/metrics/summary HTTP route."""
    res = client.get("/api/v1/metrics/summary")
    assert res.status_code == 200
    data = res.json()
    assert "status" in data
    assert "metrics" in data


def test_api_metrics_targets_endpoint():
    """Verify /api/v1/metrics/targets HTTP route."""
    res = client.get("/api/v1/metrics/targets")
    assert res.status_code == 200
    assert isinstance(res.json(), list)
