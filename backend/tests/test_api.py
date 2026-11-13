"""Integration tests for ClusterTwin REST API endpoints."""
import pytest


def test_post_simulation_valid(client):
    payload = {
        "traffic_multiplier": 2.5,
        "failure_scenario": "pod_failure",
        "memory_per_replica_mib": 512,
        "baseline_traffic_rps": 120.0,
        "current_replica_count": 4,
        "available_cluster_cpu": 4.0,
        "available_cluster_memory_mib": 8192.0,
    }
    response = client.post("/api/v1/simulations", json=payload)
    assert response.status_code == 201
    data = response.json()
    assert "id" in data
    assert data["traffic_multiplier"] == 2.5
    assert data["failure_scenario"] == "pod_failure"
    assert "estimated_cpu_demand_cores" in data
    assert "risk_level" in data
    assert len(data["chart_data"]) == 4

    # Verify retrieval by ID
    sim_id = data["id"]
    get_res = client.get(f"/api/v1/simulations/{sim_id}")
    assert get_res.status_code == 200
    assert get_res.json()["id"] == sim_id


def test_post_simulation_invalid_bounds(client):
    # Multiplier out of range (8.0 > 5.0)
    response = client.post("/api/v1/simulations", json={"traffic_multiplier": 8.0})
    assert response.status_code == 422


def test_get_simulation_not_found(client):
    response = client.get("/api/v1/simulations/SIM-NONEXISTENT")
    assert response.status_code == 404


def test_get_cluster_status(client, monkeypatch):
    from app.services.k8s_client import k8s_client
    monkeypatch.setattr(k8s_client, "is_cluster_online", lambda: False)
    response = client.get("/api/v1/cluster/status")
    assert response.status_code == 200
    data = response.json()
    assert "running_pods" in data
    assert "cpu_utilization_percent" in data
    assert "is_live_cluster" in data
    assert data["is_live_cluster"] is False  # Offline mock


def test_get_cluster_topology(client, monkeypatch):
    from app.services.k8s_client import k8s_client
    monkeypatch.setattr(k8s_client, "is_cluster_online", lambda: False)
    response = client.get("/api/v1/cluster/topology")
    assert response.status_code == 200
    data = response.json()
    assert "nodes" in data
    assert len(data["nodes"]) >= 3
    node_names = [n["id"] for n in data["nodes"]]
    assert "ingress-gw" in node_names
    assert "product-api" in node_names
    assert "order-api" in node_names


def test_execute_experiment_valid(client):
    payload = {
        "traffic_multiplier": 2.0,
        "failure_scenario": "none",
        "memory_per_replica_mib": 512,
        "duration_seconds": 30,
        "target_namespace": "kubesight-lab",
    }
    response = client.post("/api/v1/experiments", json=payload)
    assert response.status_code == 201
    data = response.json()
    assert data["status"] == "QUEUED"
    assert data["target_namespace"] == "kubesight-lab"
    assert "experiment_id" in data


def test_execute_experiment_forbidden_namespace_rejected(client):
    payload = {
        "traffic_multiplier": 2.0,
        "failure_scenario": "none",
        "memory_per_replica_mib": 512,
        "duration_seconds": 30,
        "target_namespace": "kube-system",  # Forbidden namespace
    }
    response = client.post("/api/v1/experiments", json=payload)
    assert response.status_code == 400
    assert "Security Violation" in response.json()["detail"]


def test_execute_experiment_node_failure_offline_rejected(client, monkeypatch):
    from app.services.k8s_client import k8s_client
    monkeypatch.setattr(k8s_client, "is_cluster_online", lambda: False)
    payload = {
        "traffic_multiplier": 2.0,
        "failure_scenario": "node_failure",
        "memory_per_replica_mib": 512,
        "duration_seconds": 30,
        "target_namespace": "kubesight-lab",
    }
    response = client.post("/api/v1/experiments", json=payload)
    assert response.status_code == 400
    assert "Execution Rejected" in response.json()["detail"]


def test_get_experiments_list(client):
    response = client.get("/api/v1/experiments")
    assert response.status_code == 200
    data = response.json()
    assert isinstance(data, list)
    assert len(data) >= 3


def test_get_metrics_summary(client):
    response = client.get("/api/v1/metrics/summary")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] in ("CONNECTED", "DISCONNECTED")
    assert "metrics" in data


def test_get_metrics_history(client):
    response = client.get("/api/v1/metrics/history")
    assert response.status_code == 200
    data = response.json()
    assert isinstance(data, list)
    assert len(data) > 0
