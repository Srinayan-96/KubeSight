import pytest
from app.schemas.experiment import ExperimentExecuteRequest
from app.services.experiment_orchestrator import ExperimentOrchestrator


def test_mape_calculation_formula():
    """Verify Mean Absolute Percentage Error (MAPE) calculation."""
    # Predicted = 2.0, Actual = 2.1 -> |2.1 - 2.0| / 2.1 = 0.1 / 2.1 = 4.76% -> 4.8%
    error = ExperimentOrchestrator.calculate_mape(predicted=2.0, actual=2.1)
    assert error == "4.8%"

    # Exact match -> 0.0%
    assert ExperimentOrchestrator.calculate_mape(predicted=2.0, actual=2.0) == "0.0%"

    # Zero actual safety handling
    assert ExperimentOrchestrator.calculate_mape(predicted=2.0, actual=0.0) == "0.0%"


def test_execute_experiment_predicted_only():
    """Verify pre-execution prediction staging without live workload execution."""
    req = ExperimentExecuteRequest(
        traffic_multiplier=2.5,
        failure_scenario="none",
        memory_per_replica_mib=512,
        duration_seconds=20,
        target_namespace="kubesight-lab",
        run_live_workload=False,
    )
    res = ExperimentOrchestrator.execute_experiment(req)
    assert res.status == "QUEUED"
    assert res.record.execution_status == "PREDICTED_ONLY"
    assert res.record.actual_cpu is None
    assert res.record.actual_mem_mib is None
    assert res.record.prediction_error is None
    assert res.record.predicted_cpu > 0.0


def test_execute_experiment_live_measured():
    """Verify post-execution measurement collection and MAPE forecast error calculation."""
    req = ExperimentExecuteRequest(
        traffic_multiplier=3.0,
        failure_scenario="none",
        memory_per_replica_mib=512,
        duration_seconds=15,
        target_namespace="kubesight-lab",
        run_live_workload=True,
    )
    res = ExperimentOrchestrator.execute_experiment(req)
    assert res.status == "COMPLETED"
    assert res.record.execution_status == "COMPLETED_VERIFIED"
    assert res.record.actual_cpu is not None
    assert res.record.actual_mem_mib is not None
    assert res.record.actual_latency_ms is not None
    assert res.record.actual_rps == 360.0  # 120 * 3.0
    assert "(CPU)" in res.record.prediction_error
    assert "(RAM)" in res.record.prediction_error

