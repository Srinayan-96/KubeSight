"""Pydantic schemas for cluster telemetry and service topology."""
from typing import List
from pydantic import BaseModel


class ClusterStatusResponse(BaseModel):
    running_pods: int
    total_pods: int
    pod_health: str
    cpu_utilization_percent: float
    cpu_used_cores: float
    cpu_total_cores: float
    memory_utilization_percent: float
    memory_used_gib: float
    memory_total_gib: float
    active_simulations_count: int
    is_live_cluster: bool
    cluster_context: str
    last_updated: str


class TopologyNode(BaseModel):
    id: str
    name: str
    role: str
    type: str  # 'traffic' | 'service' | 'worker' | 'storage'
    replicas: int
    status: str
    cpu_usage: str
    memory_usage: str
    rps: float
    latency_ms: float
    namespace: str


class TopologyResponse(BaseModel):
    nodes: List[TopologyNode]
    namespace: str = "kubesight-lab"
    is_live: bool = False
    last_updated: str = ""
