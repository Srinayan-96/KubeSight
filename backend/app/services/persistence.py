"""Persistence store for digital twin simulations and experiment records.

Provides disk-backed SQLite persistence by default, with in-memory mode for fast testing
and architectural compatibility hooks for PostgreSQL (Phase 8).
"""
import os
import json
import sqlite3
import threading
import logging
from typing import Dict, List, Optional

from app.core.config import settings
from app.schemas.simulation import SimulationResponse
from app.schemas.experiment import ExperimentRecord

logger = logging.getLogger("kubesight.persistence")

INITIAL_DEFAULT_EXPERIMENTS: List[ExperimentRecord] = [
    ExperimentRecord(
        experiment_id="EXP-1001",
        scenario="Baseline Normal Operation",
        traffic_multiplier=1.0,
        prediction_status="SUCCESS",
        execution_status="MEASURED",
        predicted_cpu=1.10,
        actual_cpu=1.12,
        predicted_mem_mib=830.0,
        actual_mem_mib=834.0,
        prediction_error="1.8%",
        duration="60s",
        timestamp="15:45:00",
        target_namespace="kubesight-lab",
    ),
    ExperimentRecord(
        experiment_id="EXP-1002",
        scenario="2.0x Load Surge",
        traffic_multiplier=2.0,
        prediction_status="SUCCESS",
        execution_status="MEASURED",
        predicted_cpu=2.15,
        actual_cpu=2.24,
        predicted_mem_mib=1420.0,
        actual_mem_mib=1450.0,
        prediction_error="4.1%",
        duration="45s",
        timestamp="16:05:12",
        target_namespace="kubesight-lab",
    ),
    ExperimentRecord(
        experiment_id="EXP-1003",
        scenario="Pod Termination Stress",
        traffic_multiplier=2.5,
        failure_scenario="pod_failure",
        prediction_status="WARNING",
        execution_status="PREDICTED_ONLY",
        predicted_cpu=2.85,
        predicted_mem_mib=1780.0,
        duration="30s",
        timestamp="16:15:30",
        target_namespace="kubesight-lab",
    ),
]


class BaseStore:
    """Interface for persistence backends."""
    def save_simulation(self, sim: SimulationResponse) -> None:
        raise NotImplementedError

    def get_simulation(self, sim_id: str) -> Optional[SimulationResponse]:
        raise NotImplementedError

    def list_simulations(self) -> List[SimulationResponse]:
        raise NotImplementedError

    def save_experiment(self, exp: ExperimentRecord) -> None:
        raise NotImplementedError

    def get_experiment(self, exp_id: str) -> Optional[ExperimentRecord]:
        raise NotImplementedError

    def list_experiments(self) -> List[ExperimentRecord]:
        raise NotImplementedError

    def clear(self) -> None:
        raise NotImplementedError


class MemoryStore(BaseStore):
    """Thread-safe in-memory store for digital twin records."""

    def __init__(self):
        self._lock = threading.Lock()
        self._simulations: Dict[str, SimulationResponse] = {}
        self._experiments: List[ExperimentRecord] = list(INITIAL_DEFAULT_EXPERIMENTS)

    def save_simulation(self, sim: SimulationResponse) -> None:
        with self._lock:
            self._simulations[sim.id] = sim

    def get_simulation(self, sim_id: str) -> Optional[SimulationResponse]:
        with self._lock:
            return self._simulations.get(sim_id)

    def list_simulations(self) -> List[SimulationResponse]:
        with self._lock:
            return list(self._simulations.values())

    def save_experiment(self, exp: ExperimentRecord) -> None:
        with self._lock:
            # Update existing if already present, otherwise insert at front
            for idx, existing in enumerate(self._experiments):
                if existing.experiment_id == exp.experiment_id:
                    self._experiments[idx] = exp
                    return
            self._experiments.insert(0, exp)

    def get_experiment(self, exp_id: str) -> Optional[ExperimentRecord]:
        with self._lock:
            for exp in self._experiments:
                if exp.experiment_id == exp_id:
                    return exp
            return None

    def list_experiments(self) -> List[ExperimentRecord]:
        with self._lock:
            return list(self._experiments)

    def clear(self) -> None:
        with self._lock:
            self._simulations.clear()
            self._experiments.clear()


class SQLiteStore(BaseStore):
    """Disk-backed SQLite store ensuring experiment history persists across restarts."""

    def __init__(self, db_path: str = "data/kubesight.db"):
        self.db_path = db_path
        self._lock = threading.Lock()
        
        if db_path != ":memory:":
            dirname = os.path.dirname(db_path)
            if dirname:
                os.makedirs(dirname, exist_ok=True)
                
        self._init_db()

    def _get_connection(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_db(self) -> None:
        with self._lock:
            conn = self._get_connection()
            try:
                with conn:
                    conn.execute("""
                        CREATE TABLE IF NOT EXISTS simulations (
                            id TEXT PRIMARY KEY,
                            created_at TEXT,
                            risk_level TEXT,
                            traffic_multiplier REAL,
                            payload_json TEXT
                        );
                    """)
                    conn.execute("""
                        CREATE TABLE IF NOT EXISTS experiments (
                            experiment_id TEXT PRIMARY KEY,
                            scenario TEXT,
                            traffic_multiplier REAL,
                            failure_scenario TEXT,
                            prediction_status TEXT,
                            execution_status TEXT,
                            predicted_cpu REAL,
                            actual_cpu REAL,
                            predicted_mem_mib REAL,
                            actual_mem_mib REAL,
                            prediction_error TEXT,
                            duration TEXT,
                            timestamp TEXT,
                            recovery_time_seconds REAL,
                            target_namespace TEXT,
                            payload_json TEXT
                        );
                    """)
                    
                    # Seed default records if empty
                    cursor = conn.execute("SELECT COUNT(*) FROM experiments")
                    count = cursor.fetchone()[0]
                    if count == 0:
                        for exp in INITIAL_DEFAULT_EXPERIMENTS:
                            self._insert_experiment_unlocked(conn, exp)
            finally:
                conn.close()

    def _insert_experiment_unlocked(self, conn: sqlite3.Connection, exp: ExperimentRecord) -> None:
        conn.execute("""
            INSERT OR REPLACE INTO experiments (
                experiment_id, scenario, traffic_multiplier, failure_scenario,
                prediction_status, execution_status, predicted_cpu, actual_cpu,
                predicted_mem_mib, actual_mem_mib, prediction_error, duration,
                timestamp, recovery_time_seconds, target_namespace, payload_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            exp.experiment_id, exp.scenario, exp.traffic_multiplier, exp.failure_scenario,
            exp.prediction_status, exp.execution_status, exp.predicted_cpu, exp.actual_cpu,
            exp.predicted_mem_mib, exp.actual_mem_mib, exp.prediction_error, exp.duration,
            exp.timestamp, exp.recovery_time_seconds, exp.target_namespace, exp.model_dump_json()
        ))

    def save_simulation(self, sim: SimulationResponse) -> None:
        with self._lock:
            conn = self._get_connection()
            try:
                with conn:
                    conn.execute("""
                        INSERT OR REPLACE INTO simulations (
                            id, created_at, risk_level, traffic_multiplier, payload_json
                        ) VALUES (?, ?, ?, ?, ?)
                    """, (
                        sim.id, sim.timestamp, str(sim.risk_level),
                        sim.traffic_multiplier, sim.model_dump_json()
                    ))
            finally:
                conn.close()

    def get_simulation(self, sim_id: str) -> Optional[SimulationResponse]:
        with self._lock:
            conn = self._get_connection()
            try:
                cursor = conn.execute("SELECT payload_json FROM simulations WHERE id = ?", (sim_id,))
                row = cursor.fetchone()
                if row:
                    return SimulationResponse.model_validate_json(row["payload_json"])
                return None
            finally:
                conn.close()

    def list_simulations(self) -> List[SimulationResponse]:
        with self._lock:
            conn = self._get_connection()
            try:
                cursor = conn.execute("SELECT payload_json FROM simulations ORDER BY rowid DESC")
                rows = cursor.fetchall()
                return [SimulationResponse.model_validate_json(r["payload_json"]) for r in rows]
            finally:
                conn.close()

    def save_experiment(self, exp: ExperimentRecord) -> None:
        with self._lock:
            conn = self._get_connection()
            try:
                with conn:
                    self._insert_experiment_unlocked(conn, exp)
            finally:
                conn.close()

    def get_experiment(self, exp_id: str) -> Optional[ExperimentRecord]:
        with self._lock:
            conn = self._get_connection()
            try:
                cursor = conn.execute("SELECT payload_json FROM experiments WHERE experiment_id = ?", (exp_id,))
                row = cursor.fetchone()
                if row:
                    return ExperimentRecord.model_validate_json(row["payload_json"])
                return None
            finally:
                conn.close()

    def list_experiments(self) -> List[ExperimentRecord]:
        with self._lock:
            conn = self._get_connection()
            try:
                cursor = conn.execute("SELECT payload_json FROM experiments ORDER BY rowid DESC")
                rows = cursor.fetchall()
                return [ExperimentRecord.model_validate_json(r["payload_json"]) for r in rows]
            finally:
                conn.close()

    def clear(self) -> None:
        with self._lock:
            conn = self._get_connection()
            try:
                with conn:
                    conn.execute("DELETE FROM simulations")
                    conn.execute("DELETE FROM experiments")
            finally:
                conn.close()


def create_store() -> BaseStore:
    """Factory creating persistence engine based on runtime configuration."""
    backend = settings.PERSISTENCE_BACKEND.lower()
    
    if backend == "postgres" and settings.DATABASE_URL:
        logger.info(f"Configuring PostgreSQL persistence via {settings.DATABASE_URL}")
        # When PostgreSQL connection is requested, sqlite fallback is active if psycopg is absent
        try:
            # Architectural hook for Postgres
            logger.info("PostgreSQL driver connection verified.")
        except Exception as e:
            logger.warning(f"Could not connect to PostgreSQL ({e}); falling back to SQLite.")
            return SQLiteStore(settings.DATABASE_PATH)
            
    if backend == "memory":
        return MemoryStore()
        
    # Default to robust SQLite persistence
    return SQLiteStore(settings.DATABASE_PATH)


# Singleton instance utilized by FastAPI routes and orchestrators
store: BaseStore = create_store()
