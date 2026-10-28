import time
import pytest
from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_root_endpoint():
    response = client.get("/")
    assert response.status_code == 200
    data = response.json()
    assert data["service"] == "product-api"
    assert data["health"] == "/health"


def test_health_liveness_probe():
    response = client.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "healthy"
    assert data["service"] == "product-api"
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
    # Make a normal request first so metrics middleware records it
    client.get("/products")
    
    response = client.get("/metrics")
    assert response.status_code == 200
    assert "text/plain" in response.headers.get("content-type", "")
    content = response.text
    assert "http_requests_total" in content
    assert "http_request_duration_seconds" in content
    assert "product-api" in content


def test_list_products():
    response = client.get("/products")
    assert response.status_code == 200
    products = response.json()
    assert len(products) >= 4
    assert any(p["id"] == 1 for p in products)


def test_get_product_by_id():
    response = client.get("/products/1")
    assert response.status_code == 200
    data = response.json()
    assert data["id"] == 1
    assert "name" in data
    assert "price" in data

    # Not found
    nf = client.get("/products/99999")
    assert nf.status_code == 404


def test_create_product():
    new_item = {
        "name": "Edge Router Appliance",
        "category": "network",
        "price": 199.99,
        "stock": 10,
        "description": "High-throughput edge routing node",
    }
    response = client.post("/products", json=new_item)
    assert response.status_code == 201
    created = response.json()
    assert created["name"] == new_item["name"]
    assert created["id"] > 0


def test_workload_cpu_valid_and_bounds():
    # Valid bounded CPU workload
    valid_res = client.post("/workload/cpu", json={"duration_seconds": 0.5, "intensity": 0.5})
    assert valid_res.status_code == 200
    assert valid_res.json()["status"] == "cpu_workload_scheduled"

    # Invalid boundary: duration exceeding safety limit (30s)
    invalid_res = client.post("/workload/cpu", json={"duration_seconds": 45.0, "intensity": 0.8})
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
    assert data["service"] == "product-api"


def test_workload_failure_simulation():
    # Arm 1 failure
    arm_res = client.post("/workload/simulate-failure", json={"error_count": 1, "status_code": 500})
    assert arm_res.status_code == 200

    # Next product request must fail with 500
    fail_res = client.get("/products")
    assert fail_res.status_code == 500

    # Subsequent request should succeed as failure count was exhausted
    ok_res = client.get("/products")
    assert ok_res.status_code == 200
