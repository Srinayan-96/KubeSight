"""Pydantic schemas for What-If simulation requests and deterministic predictions."""
from enum import Enum
from typing import List, Optional
from pydantic import BaseModel, Field, field_validator


class FailureScenarioEnum(str, Enum):
    NONE = "none"
    POD_FAILURE = "pod_failure"
    NODE_FAILURE = "node_failure"


class RiskLevelEnum(str, Enum):
    LOW = "LOW"
    MODERATE = "MODERATE"
    HIGH = "HIGH"
    CRITICAL = "CRITICAL"


class ChartDataPoint(BaseModel):
    metric: str
    baseline: float
    predicted: float
    unit: str


class SimulationRequest(BaseModel):
    traffic_multiplier: float = Field(
        2.0, 
        ge=1.0, 
        le=5.0, 
        description="Traffic multiplier factor between 1.0x and 5.0x"
    )
    failure_scenario: FailureScenarioEnum = Field(
        default=FailureScenarioEnum.NONE,
        description="Chaos failure scenario to simulate"
    )
    memory_per_replica_mib: int = Field(
        512, 
        ge=256, 
        le=1024, 
        description="Memory limit per pod replica in MiB"
    )
    baseline_traffic_rps: float = Field(
        120.0, 
        gt=0.0, 
        description="Baseline throughput in requests per second"
    )
    current_replica_count: int = Field(
        4, 
        ge=0, 
        description="Current replica count across services"
    )
    available_cluster_cpu: float = Field(
        4.0, 
        gt=0.0, 
        description="Available CPU capacity on the host or node in cores"
    )
    available_cluster_memory_mib: float = Field(
        8192.0, 
        gt=0.0, 
        description="Available memory capacity on the node in MiB"
    )

    @field_validator("traffic_multiplier")
    @classmethod
    def validate_multiplier(cls, v: float) -> float:
        if v < 1.0 or v > 5.0:
            raise ValueError("Traffic multiplier must be between 1.0 and 5.0")
        return round(v, 2)


class SimulationResponse(BaseModel):
    id: str
    timestamp: str
    scenario_description: str
    traffic_multiplier: float
    failure_scenario: str
    memory_per_replica_mib: int
    estimated_cpu_demand_cores: float
    baseline_cpu_cores: float
    estimated_memory_demand_mib: float
    baseline_memory_mib: float
    estimated_replicas_required: int
    baseline_replicas: int
    capacity_utilization_percent: float
    risk_level: RiskLevelEnum
    risk_explanation: str
    potential_bottlenecks: List[str]
    model_assumptions: List[str]
    chart_data: List[ChartDataPoint]
