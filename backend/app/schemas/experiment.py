"""Pydantic schemas for experiments execution, comparison, and history."""
from typing import Optional
from pydantic import BaseModel, Field


class ExperimentRecord(BaseModel):
    experiment_id: str
    scenario: str
    traffic_multiplier: float
    failure_scenario: str = "none"
    prediction_status: str
    execution_status: str
    predicted_cpu: float
    actual_cpu: Optional[float] = None
    predicted_mem_mib: float
    actual_mem_mib: Optional[float] = None
    predicted_latency_ms: Optional[float] = None
    actual_latency_ms: Optional[float] = None
    actual_rps: Optional[float] = None
    recovery_time_seconds: Optional[float] = None
    prediction_error: Optional[str] = None
    duration: str
    timestamp: str
    target_namespace: str = "kubesight-lab"


class ExperimentExecuteRequest(BaseModel):
    traffic_multiplier: float = Field(2.0, ge=1.0, le=5.0)
    failure_scenario: str = "none"
    memory_per_replica_mib: int = Field(512, ge=256, le=1024)
    duration_seconds: int = Field(30, ge=5, le=120)
    target_namespace: str = Field("kubesight-lab")
    run_live_workload: bool = Field(False, description="Execute real load test against microservices")
    confirmed: bool = Field(True, description="Explicit user confirmation required")


class ExperimentResponse(BaseModel):
    experiment_id: str
    status: str
    message: str
    target_namespace: str
    duration_seconds: int
    record: ExperimentRecord
