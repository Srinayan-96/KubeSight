import pytest
from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_root_discovery():
    response = client.get("/")
    assert response.status_code == 200
    data = response.json()
    assert data["service"] == "order-api"
    assert data["health"] == "/health"
    assert "orders" in data


def test_health_liveness_probe():
    response = client.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "healthy"
    assert data["service"] == "order-api"
    assert "uptime_seconds" in data
    assert data["uptime_seconds"] >= 0


def test_readiness_probe_and_toggle():
    # Initially ready
    res1 = client.get("/ready")
    assert res1.status_code == 200
    assert res1.json()["status"] == "ready"

    # Toggle unready
    res_toggle1 = client.post("/ready/toggle")
    assert res_toggle1.status_code == 200
    assert res_toggle1.json()["is_ready"] is False

    # Check unready returns 503
    res2 = client.get("/ready")
    assert res2.status_code == 503
    assert res2.json()["status"] == "not_ready"

    # Toggle back to ready
    res_toggle2 = client.post("/ready/toggle")
    assert res_toggle2.status_code == 200
    assert res_toggle2.json()["is_ready"] is True

    # Check ready returns 200 again
    res3 = client.get("/ready")
    assert res3.status_code == 200


def test_prometheus_metrics_endpoint():
    # Execute a request to generate metrics
    client.get("/orders")

    response = client.get("/metrics")
    assert response.status_code == 200
    assert "text/plain" in response.headers.get("content-type", "")
    content = response.text
    assert "order_api_http_requests_total" in content
    assert "order_api_http_request_duration_seconds" in content
    assert "order-api" in content


def test_list_orders():
    response = client.get("/orders")
    assert response.status_code == 200
    orders = response.json()
    assert len(orders) >= 2
    assert any(o["id"] == 1 for o in orders)


def test_get_order_by_id():
    response = client.get("/orders/1")
    assert response.status_code == 200
    data = response.json()
    assert data["id"] == 1
    assert data["product_id"] == 1
    assert data["total_price"] > 0

    # Non-existent order
    nf = client.get("/orders/99999")
    assert nf.status_code == 404


def test_create_order():
    order_payload = {
        "product_id": 2,
        "quantity": 3,
        "customer_id": "test-client-99",
    }
    response = client.post("/orders", json=order_payload)
    assert response.status_code == 201
    created = response.json()
    assert created["product_id"] == 2
    assert created["quantity"] == 3
    assert created["customer_id"] == "test-client-99"
    # Unit price for product 2 is 120.00 * 3 = 360.00
    assert created["total_price"] == 360.00
    assert created["id"] > 0


def test_workload_cpu_valid_and_bounds():
    # Valid bounded CPU workload
    valid_res = client.post("/workload/cpu", json={"duration_seconds": 0.5, "intensity": 0.5})
    assert valid_res.status_code == 200
    assert valid_res.json()["status"] == "cpu_workload_scheduled"

    # Invalid boundary: duration exceeding safety limit (30s)
    invalid_res = client.post("/workload/cpu", json={"duration_seconds": 60.0, "intensity": 0.8})
    assert invalid_res.status_code == 422


def test_workload_memory_valid_and_bounds():
    # Valid bounded memory workload (5 MiB for 1 sec)
    valid_res = client.post("/workload/memory", json={"size_mib": 5, "duration_seconds": 1.0})
    assert valid_res.status_code == 200
    assert valid_res.json()["status"] == "memory_workload_active"

    # Invalid boundary: size exceeding safety limit (256 MiB)
    invalid_res = client.post("/workload/memory", json={"size_mib": 512, "duration_seconds": 5.0})
    assert invalid_res.status_code == 422


def test_workload_status():
    response = client.get("/workload/status")
    assert response.status_code == 200
    data = response.json()
    assert "active_cpu_tasks" in data
    assert "total_simulated_memory_mib" in data
    assert data["service"] == "order-api"


def test_workload_failure_simulation():
    # Arm 1 failure
    arm_res = client.post("/workload/simulate-failure", json={"error_count": 1, "status_code": 500})
    assert arm_res.status_code == 200

    # Next orders request must fail with 500
    fail_res = client.get("/orders")
    assert fail_res.status_code == 500

    # Subsequent request should succeed as failure count was exhausted
    ok_res = client.get("/orders")
    assert ok_res.status_code == 200

import pytest
from unittest.mock import patch, AsyncMock
from fastapi.testclient import TestClient
from app.main import app
import app.routes.orders as orders_module

def test_create_order_with_product_api_online():
    import httpx
    from unittest.mock import patch
    
    mock_response = httpx.Response(
        status_code=200,
        json={
            "id": 1,
            "name": "Live Cluster Node",
            "price": 500.0,
            "category": "compute",
            "stock": 10,
        },
        request=httpx.Request("GET", "http://localhost:8001/products/1"),
    )

    with patch("httpx.AsyncClient.get", return_value=mock_response):
        res = client.post("/orders", json={"product_id": 1, "quantity": 2, "customer_id": "cust-live-test"})
        assert res.status_code == 201
        data = res.json()
        assert data["product_name"] == "Live Cluster Node"
        assert data["unit_price"] == 500.0
        assert data["total_price"] == 1000.0
        assert data["status"] == "confirmed"
