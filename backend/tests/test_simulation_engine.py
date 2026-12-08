"""Unit tests for the Deterministic Digital Twin Simulation Engine.

Verifies transparent mathematical formulas across normal conditions, extreme bounds,
failure scenarios, zero-replica anomalies, and resource exhaustion.
"""
import pytest
from pydantic import ValidationError

from app.schemas.simulation import (
    SimulationRequest,
    FailureScenarioEnum,
    RiskLevelEnum,
)
from app.services.simulation_engine import SimulationEngine


def test_simulation_normal_case():
    """Verify standard What-If scenario (2.0x traffic, 512 MiB, no failure)."""
    req = SimulationRequest(
        traffic_multiplier=2.0,
        failure_scenario=FailureScenarioEnum.NONE,
        memory_per_replica_mib=512,
        baseline_traffic_rps=120.0,
        current_replica_count=4,
        available_cluster_cpu=4.0,
        available_cluster_memory_mib=8192.0,
    )
    result = SimulationEngine.calculate_prediction(req)

    assert result.traffic_multiplier == 2.0
    assert result.failure_scenario == "none"
    assert result.baseline_cpu_cores == 1.12
    # At 2.0x, 240 RPS. The engine uses max(current_replica_count, ceil(rps/capacity)).
    # ceil(240/110)=3, but max(4, 3)=4 since current_replica_count=4.
    assert result.estimated_replicas_required >= 3
    assert result.estimated_cpu_demand_cores > result.baseline_cpu_cores
    assert result.estimated_memory_demand_mib > 0
    assert result.capacity_utilization_percent > 0
    assert result.risk_level in [RiskLevelEnum.LOW, RiskLevelEnum.MODERATE]
    assert len(result.chart_data) == 4
    assert len(result.model_assumptions) > 0


def test_simulation_high_traffic_boundary():
    """Verify upper bound traffic surge (5.0x multiplier)."""
    req = SimulationRequest(
        traffic_multiplier=5.0,
        failure_scenario=FailureScenarioEnum.NONE,
        memory_per_replica_mib=512,
        baseline_traffic_rps=120.0,
        current_replica_count=4,
        available_cluster_cpu=4.0,
        available_cluster_memory_mib=8192.0,
    )
    result = SimulationEngine.calculate_prediction(req)

    assert result.traffic_multiplier == 5.0
    # 5.0x * 120 RPS = 600 RPS => ceil(600/110) = 6 replicas
    assert result.estimated_replicas_required >= 6
    assert result.estimated_cpu_demand_cores > 4.5  # Substantial load
    assert any("CPU Throttling Risk" in b for b in result.potential_bottlenecks)
    assert result.risk_level in [RiskLevelEnum.HIGH, RiskLevelEnum.CRITICAL]


def test_simulation_resource_exhaustion():
    """Verify resource exhaustion triggers CRITICAL risk and bottlenecks."""
    req = SimulationRequest(
        traffic_multiplier=4.5,
        failure_scenario=FailureScenarioEnum.POD_FAILURE,
        memory_per_replica_mib=1024,
        baseline_traffic_rps=120.0,
        current_replica_count=4,
        available_cluster_cpu=2.0,  # Highly constrained node
        available_cluster_memory_mib=2048.0,
    )
    result = SimulationEngine.calculate_prediction(req)

    assert result.risk_level == RiskLevelEnum.CRITICAL
    assert result.capacity_utilization_percent > 90.0
    assert any("CPU Throttling Risk" in b for b in result.potential_bottlenecks)
    assert any("Memory Pressure" in b for b in result.potential_bottlenecks)


def test_simulation_zero_replicas_graceful_handling():
    """Verify that 0 current replicas is handled gracefully without divide-by-zero."""
    req = SimulationRequest(
        traffic_multiplier=1.0,
        failure_scenario=FailureScenarioEnum.NONE,
        memory_per_replica_mib=512,
        baseline_traffic_rps=120.0,
        current_replica_count=0,  # Zero pods initially
        available_cluster_cpu=4.0,
        available_cluster_memory_mib=8192.0,
    )
    result = SimulationEngine.calculate_prediction(req)

    # Engine calculates that to handle 120 RPS, at least 2 replicas are required
    assert result.estimated_replicas_required >= 2
    assert any("Zero Replica Anomaly" in b for b in result.potential_bottlenecks)


def test_simulation_failure_scenario_pod_failure():
    """Verify pod failure penalty adds restart overhead and maintains quorum."""
    normal_req = SimulationRequest(
        traffic_multiplier=2.0,
        failure_scenario=FailureScenarioEnum.NONE,
        memory_per_replica_mib=512,
    )
    fail_req = SimulationRequest(
        traffic_multiplier=2.0,
        failure_scenario=FailureScenarioEnum.POD_FAILURE,
        memory_per_replica_mib=512,
    )

    normal_res = SimulationEngine.calculate_prediction(normal_req)
    fail_res = SimulationEngine.calculate_prediction(fail_req)

    # Pod failure should exhibit higher CPU demand due to restart penalty (+0.45)
    assert fail_res.estimated_cpu_demand_cores > normal_res.estimated_cpu_demand_cores
    assert any("Failover Penalty" in b for b in fail_res.potential_bottlenecks)
    assert fail_res.risk_level in [RiskLevelEnum.HIGH, RiskLevelEnum.CRITICAL]


def test_simulation_failure_scenario_node_failure():
    """Verify node failure scenario applies eviction penalty."""
    req = SimulationRequest(
        traffic_multiplier=2.0,
        failure_scenario=FailureScenarioEnum.NODE_FAILURE,
        memory_per_replica_mib=512,
    )
    result = SimulationEngine.calculate_prediction(req)

    assert any("Scheduler Contention" in b for b in result.potential_bottlenecks)
    assert result.estimated_replicas_required >= 4


def test_simulation_invalid_inputs_validation():
    """Verify Pydantic input bounds validation against the current schema bounds.
    
    After the What-If extension: traffic_multiplier ge=0.1 le=50.0,
    memory_per_replica_mib ge=8 le=65536.
    """
    # Multiplier below minimum (< 0.1)
    with pytest.raises(ValidationError):
        SimulationRequest(traffic_multiplier=0.0)

    # Multiplier above maximum (> 50.0)
    with pytest.raises(ValidationError):
        SimulationRequest(traffic_multiplier=51.0)

    # Memory below minimum (< 8 MiB)
    with pytest.raises(ValidationError):
        SimulationRequest(memory_per_replica_mib=4)

    # Memory above maximum (> 65536 MiB)
    with pytest.raises(ValidationError):
        SimulationRequest(memory_per_replica_mib=65537)
