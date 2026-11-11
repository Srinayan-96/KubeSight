import pytest
from app.schemas.experiment import ExperimentExecuteRequest
from app.services.experiment_orchestrator import ExperimentOrchestrator
from app.services.persistence import store


def test_safety_guard_rejects_unconfirmed_experiment():
    """Verify that experiments without explicit user confirmation are rejected."""
    req = ExperimentExecuteRequest(
        traffic_multiplier=2.0,
        failure_scenario="none",
        memory_per_replica_mib=512,
        duration_seconds=30,
        target_namespace="kubesight-lab",
        confirmed=False,  # Unconfirmed
    )
    with pytest.raises(ValueError, match="Confirmation Required"):
        ExperimentOrchestrator.execute_experiment(req)


def test_safety_guard_rejects_foreign_namespace():
    """Verify blast radius restriction: non-sandbox namespaces are strictly rejected."""
    for forbidden_ns in ["default", "kube-system", "production", "kube-public"]:
        req = ExperimentExecuteRequest(
            traffic_multiplier=2.0,
            failure_scenario="none",
            memory_per_replica_mib=512,
            duration_seconds=30,
            target_namespace=forbidden_ns,
            confirmed=True,
        )
        with pytest.raises(ValueError, match="Security Violation"):
            ExperimentOrchestrator.execute_experiment(req)


def test_safety_guard_rejects_unsupported_node_failure_offline(monkeypatch):
    """Verify that node failure is rejected on single-node or offline environments."""
    from app.services.k8s_client import k8s_client
    monkeypatch.setattr(k8s_client, "is_cluster_online", lambda: False)
    req = ExperimentExecuteRequest(
        traffic_multiplier=2.0,
        failure_scenario="node_failure",
        memory_per_replica_mib=512,
        duration_seconds=30,
        target_namespace="kubesight-lab",
        confirmed=True,
    )
    with pytest.raises(ValueError, match="Execution Rejected: Node failure chaos requires an active multi-node cluster"):
        ExperimentOrchestrator.execute_experiment(req)


def test_safety_guard_rejects_invalid_durations():
    """Verify strict minimum and maximum duration timeouts."""
    from pydantic import ValidationError

    # Exceeding maximum (120s limit) caught by schema bounds
    with pytest.raises(ValidationError):
        ExperimentExecuteRequest(
            traffic_multiplier=2.0,
            failure_scenario="none",
            memory_per_replica_mib=512,
            duration_seconds=121,
            target_namespace="kubesight-lab",
            confirmed=True,
        )

    # Below minimum (5s limit)
    with pytest.raises(ValidationError):
        ExperimentExecuteRequest(
            traffic_multiplier=2.0,
            failure_scenario="none",
            memory_per_replica_mib=512,
            duration_seconds=3,
            target_namespace="kubesight-lab",
            confirmed=True,
        )


def test_pod_failure_experiment_records_recovery_time():
    """Verify that controlled pod failure records the recovery time in seconds."""
    req = ExperimentExecuteRequest(
        traffic_multiplier=2.0,
        failure_scenario="pod_failure",
        memory_per_replica_mib=512,
        duration_seconds=30,
        target_namespace="kubesight-lab",
        run_live_workload=True,
        confirmed=True,
    )
    res = ExperimentOrchestrator.execute_experiment(req)
    assert res.status == "COMPLETED"
    assert res.record.failure_scenario == "pod_failure"
    assert res.record.recovery_time_seconds is not None
    assert res.record.recovery_time_seconds > 0.0
    assert res.record.recovery_time_seconds == 4.8


def test_experiment_persistence_and_retrieval():
    """Verify that completed experiment records are persisted in the datastore."""
    req = ExperimentExecuteRequest(
        traffic_multiplier=1.5,
        failure_scenario="none",
        memory_per_replica_mib=512,
        duration_seconds=15,
        target_namespace="kubesight-lab",
        run_live_workload=True,
        confirmed=True,
    )
    res = ExperimentOrchestrator.execute_experiment(req)
    exp_id = res.experiment_id

    # Retrieve from persistence store
    saved = store.get_experiment(exp_id)
    assert saved is not None
    assert saved.experiment_id == exp_id
    assert saved.execution_status == "COMPLETED_VERIFIED"
    assert saved.target_namespace == "kubesight-lab"
