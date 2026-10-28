"""API v1 router assembly."""
from fastapi import APIRouter
from .cluster import router as cluster_router
from .simulations import router as simulations_router
from .experiments import router as experiments_router
from .metrics import router as metrics_router

api_v1_router = APIRouter()
api_v1_router.include_router(cluster_router, prefix="/cluster", tags=["Cluster"])
api_v1_router.include_router(simulations_router, prefix="/simulations", tags=["Simulations"])
api_v1_router.include_router(experiments_router, prefix="/experiments", tags=["Experiments"])
api_v1_router.include_router(metrics_router, prefix="/metrics", tags=["Metrics"])

__all__ = ["api_v1_router"]
