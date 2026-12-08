"""API v1 router assembly."""
from fastapi import APIRouter
from .cluster import router as cluster_router
from .simulations import router as simulations_router
from .metrics import router as metrics_router
from .workload import router as workload_router
from .sandbox_ws import router as sandbox_ws_router
from .observability import router as observability_router

api_v1_router = APIRouter()
api_v1_router.include_router(cluster_router,       prefix="/cluster",       tags=["Cluster"])
api_v1_router.include_router(simulations_router,   prefix="/simulations",   tags=["Simulations"])
api_v1_router.include_router(metrics_router,       prefix="/metrics",       tags=["Metrics"])
api_v1_router.include_router(workload_router,      prefix="/workload",      tags=["Workload Sandbox"])
api_v1_router.include_router(sandbox_ws_router,    prefix="/ws",            tags=["WebSocket Streams"])
api_v1_router.include_router(observability_router, prefix="/observability", tags=["Observability"])

__all__ = ["api_v1_router"]

__all__ = ["api_v1_router"]
