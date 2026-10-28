"""FastAPI Main Entrypoint for KubeSight Platform."""
from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.core.config import settings
from app.api.v1 import api_v1_router

app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    description="KubeSight — Kubernetes Infrastructure & What-If Simulator API.",
    docs_url="/docs",
    redoc_url="/redoc",
)

# Configure CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include v1 Router
app.include_router(api_v1_router, prefix=settings.API_V1_PREFIX)


@app.get("/health", tags=["Health"], summary="Health Check")
def health_check():
    """Liveness probe and system health status."""
    return {
        "status": "UP",
        "service": "kubesight-backend",
        "version": settings.VERSION,
        "target_namespace": settings.TARGET_NAMESPACE,
    }


@app.get("/", tags=["Root"])
def root():
    """Root redirect / API discovery."""
    return {
        "message": "Welcome to KubeSight API",
        "docs": "/docs",
        "health": "/health",
        "api_v1": settings.API_V1_PREFIX,
    }
