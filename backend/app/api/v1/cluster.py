"""Cluster endpoints for status and service topology."""
from typing import Optional, List
from fastapi import APIRouter, Query
from app.schemas.cluster import ClusterStatusResponse, TopologyResponse
from app.services.k8s_client import k8s_client

router = APIRouter()


@router.get("/status", response_model=ClusterStatusResponse, summary="Get Cluster Telemetry Status")
def get_cluster_status(namespace: Optional[str] = Query(None, description="Target namespace (e.g. kubesight-lab, kubesight-fragile, kubesight-prod)")):
    """Returns cluster resource utilization, pod status, and connectivity."""
    return k8s_client.get_cluster_status(namespace=namespace)


@router.get("/topology", response_model=TopologyResponse, summary="Get Service Topology Graph")
def get_topology(namespace: Optional[str] = Query(None, description="Target namespace")):
    """Returns the microservice topology and dependency hierarchy."""
    return k8s_client.get_topology(namespace=namespace)


@router.get("/environments", summary="List Available Kubernetes Environments")
def list_environments() -> List[dict]:
    """Lists available cluster environments for resilience comparison."""
    return [
        {
            "id": "kubesight-prod",
            "name": "Production-Ready HA Cluster",
            "tag": "Production Ready",
            "description": "3 Replicas per service, Pod Disruption Budgets, Horizontal Pod Autoscaling (HPA), 512MiB memory bounds.",
            "resilience": "High",
        },
        {
            "id": "kubesight-fragile",
            "name": "Vulnerable Fragile Cluster",
            "tag": "Anti-Pattern",
            "description": "Single replica (no redundancy), 64MiB memory bounds (OOMKilled under surge), aggressive 1s probes.",
            "resilience": "Vulnerable",
        },
        {
            "id": "kubesight-lab",
            "name": "Sandbox Lab Cluster",
            "tag": "Lab Default",
            "description": "Standard 2-replica lab architecture with ResourceQuotas and moderate limits.",
            "resilience": "Standard",
        },
    ]

