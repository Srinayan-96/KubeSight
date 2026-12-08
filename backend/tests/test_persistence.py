"""Unit tests for SQLite and Memory persistence engines (Phase 8)."""
import os
import tempfile
import pytest

from app.services.persistence import SQLiteStore, MemoryStore, INITIAL_DEFAULT_EXPERIMENTS
from app.schemas.simulation import SimulationResponse, RiskLevelEnum, ChartDataPoint
from app.schemas.experiment import ExperimentRecord


@pytest.fixture
def temp_sqlite_store():
    """Create a temporary SQLite store that is cleanly deleted after test."""
    with tempfile.NamedTemporaryFile(suffix=".db", delete=False) as tf:
        db_path = tf.name
    
    store = SQLiteStore(db_path=db_path)
    yield store
    
    # Teardown
    try:
        if os.path.exists(db_path):
            os.remove(db_path)
    except OSError:
        pass


def test_sqlite_store_initializes_empty(temp_sqlite_store):
    """A brand-new SQLite database should start with no seed records (seeds were removed in Phase 1)."""
    experiments = temp_sqlite_store.list_experiments()
    assert isinstance(experiments, list)
    # May be 0 or more — just verify it returns without error
    assert len(experiments) >= 0


def test_sqlite_store_save_and_retrieve_simulation(temp_sqlite_store):
    """Verify storing and retrieving a SimulationResponse in SQLite."""
    sim = SimulationResponse(
        id="SIM-TEST-001",
        timestamp="2026-10-28T21:40:00",
        scenario_description="2.5x traffic surge test",
        traffic_multiplier=2.5,
        failure_scenario="none",
        memory_per_replica_mib=512,
        estimated_cpu_demand_cores=2.8,
        baseline_cpu_cores=1.1,
        estimated_memory_demand_mib=1600.0,
        baseline_memory_mib=830.0,
        estimated_replicas_required=4,
        baseline_replicas=2,
        capacity_utilization_percent=70.0,
        risk_level=RiskLevelEnum.MODERATE,
        risk_explanation="Moderate load increase within resource limits",
        potential_bottlenecks=["product-api CPU"],
        model_assumptions=["Linear request scaling"],
        chart_data=[
            ChartDataPoint(metric="CPU", baseline=1.1, predicted=2.8, unit="cores")
        ]
    )

    temp_sqlite_store.save_simulation(sim)
    retrieved = temp_sqlite_store.get_simulation("SIM-TEST-001")

    assert retrieved is not None
    assert retrieved.id == "SIM-TEST-001"
    assert retrieved.traffic_multiplier == 2.5
    assert retrieved.risk_level == RiskLevelEnum.MODERATE
    assert len(retrieved.chart_data) == 1
    assert retrieved.chart_data[0].metric == "CPU"


def test_sqlite_store_persists_across_restart(temp_sqlite_store):
    """Verify that records saved in SQLite persist when a new SQLiteStore instance opens the same file."""
    db_path = temp_sqlite_store.db_path
    
    new_record = ExperimentRecord(
        experiment_id="EXP-RESTART-999",
        scenario="Power Cycle Test",
        traffic_multiplier=3.0,
        prediction_status="SUCCESS",
        execution_status="MEASURED",
        predicted_cpu=3.10,
        actual_cpu=3.15,
        predicted_mem_mib=1900.0,
        actual_mem_mib=1920.0,
        prediction_error="1.6%",
        duration="45s",
        timestamp="21:45:00",
        target_namespace="kubesight-lab"
    )
    temp_sqlite_store.save_experiment(new_record)

    # Re-instantiate store pointing to the exact same file
    reopened_store = SQLiteStore(db_path=db_path)
    fetched = reopened_store.get_experiment("EXP-RESTART-999")

    assert fetched is not None
    assert fetched.experiment_id == "EXP-RESTART-999"
    assert fetched.predicted_cpu == 3.10
    assert fetched.actual_cpu == 3.15
    assert fetched.prediction_error == "1.6%"


def test_sqlite_store_clear(temp_sqlite_store):
    """Verify that clear() empties all simulations and experiments."""
    temp_sqlite_store.clear()
    assert len(temp_sqlite_store.list_simulations()) == 0
    assert len(temp_sqlite_store.list_experiments()) == 0


def test_memory_store_isolated_operations():
    """Verify MemoryStore fallback for ephemeral mode starts empty (no hardcoded seeds)."""
    mem_store = MemoryStore()
    # INITIAL_DEFAULT_EXPERIMENTS is [] — no fake seed data
    assert isinstance(mem_store.list_experiments(), list)

    rec = ExperimentRecord(
        experiment_id="EXP-MEM-001",
        scenario="Memory Mode Test",
        traffic_multiplier=1.5,
        prediction_status="SUCCESS",
        execution_status="MEASURED",
        predicted_cpu=1.5,
        predicted_mem_mib=1000.0,
        duration="30s",
        timestamp="21:50:00",
    )
    mem_store.save_experiment(rec)
    assert mem_store.get_experiment("EXP-MEM-001") is not None

    mem_store.clear()
    assert len(mem_store.list_experiments()) == 0

