import pytest
from app.schemas.simulation import SimulationRequest, FailureScenarioEnum, RiskLevelEnum
from app.services.simulation_engine import SimulationEngine


def test_simulation_memory_bounded_by_limit():
    """Unit test required by Item B:
    limit=64, measured=13, replicas=1 must never return an estimate above 64 MiB.
    """
    req = SimulationRequest(
        traffic_multiplier=3.0,
        failure_scenario=FailureScenarioEnum.NONE,
        memory_per_replica_mib=64,
        measured_working_set_mib=13.0,
        current_replica_count=1,
        baseline_traffic_rps=20.0,
        available_cluster_cpu=4.0,
        available_cluster_memory_mib=8192.0,
    )
    res = SimulationEngine.calculate_prediction(req)

    # 1. Baseline memory must match measured working set (13.0 MiB)
    assert res.baseline_memory_mib == 13.0, f"Expected 13.0 MiB baseline, got {res.baseline_memory_mib}"

    # 2. Estimated memory must NEVER exceed the 64 MiB container limit
    assert res.estimated_memory_demand_mib <= 64.0, (
        f"Estimated memory {res.estimated_memory_demand_mib} MiB exceeded container limit 64 MiB!"
    )

    # 3. Exactly 1 replica should be retained for small 20 RPS throughput
    assert res.estimated_replicas_required == 1


def test_simulation_memory_flags_oom_when_limit_exceeded():
    """Unit test confirming that OOM risk is flagged when demand exceeds limit."""
    req = SimulationRequest(
        traffic_multiplier=5.0,
        failure_scenario=FailureScenarioEnum.POD_FAILURE,
        memory_per_replica_mib=14,  # Fragile limit: 14 MiB
        measured_working_set_mib=13.0,
        current_replica_count=1,
        baseline_traffic_rps=100.0,
        available_cluster_cpu=4.0,
        available_cluster_memory_mib=8192.0,
    )
    res = SimulationEngine.calculate_prediction(req)

    # Should flag CRITICAL OOM risk
    assert res.risk_level == RiskLevelEnum.CRITICAL
    oom_findings = [b for b in res.potential_bottlenecks if "OOMKilled" in b]
    assert len(oom_findings) > 0, "Expected OOMKilled risk finding in bottlenecks"

