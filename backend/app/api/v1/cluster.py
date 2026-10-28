"""Cluster endpoints for status and service topology."""
from fastapi import APIRouter
from app.schemas.cluster import ClusterStatusResponse, TopologyResponse
from app.services.k8s_client import k8s_client

router = APIRouter()


@router.get("/status", response_model=ClusterStatusResponse, summary="Get Cluster Telemetry Status")
def get_cluster_status():
    """Returns cluster resource utilization, pod status, and connectivity."""
    return k8s_client.get_cluster_status()


@router.get("/topology", response_model=TopologyResponse, summary="Get Service Topology Graph")
def get_topology():
    """Returns the microservice topology and dependency hierarchy."""
    return k8s_client.get_topology()
