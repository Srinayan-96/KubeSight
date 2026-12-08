"""FastAPI Main Entrypoint for KubeSight Platform."""
import os
from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, FileResponse, Response
from fastapi.staticfiles import StaticFiles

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


@app.on_event("startup")
def startup_event():
    """Initializes background sandbox reaper and performs orphan sweep on startup."""
    try:
        from app.services.dynamic_sandbox import DynamicSandboxManager
        DynamicSandboxManager.init_lifecycle()
    except Exception as e:
        print(f"[Startup Warning] Could not initialize sandbox lifecycle: {e}")


@app.get("/health", tags=["Health"], summary="Health Check")
def health_check():
    """Liveness probe and system health status."""
    return {
        "status": "UP",
        "service": "kubesight-backend",
        "version": settings.VERSION,
        "target_namespace": settings.TARGET_NAMESPACE,
    }


@app.get("/metrics", tags=["Observability"], summary="Prometheus Metrics Scrape Endpoint",
         response_class=Response)
def prometheus_metrics():
    """Exposes backend + sandbox workload metrics in Prometheus text format.

    Scraped by Prometheus at the 'kubesight-backend' job.
    Includes sandbox_pod_ready, sandbox_pod_restarts_total,
    sandbox_pod_cpu_millicores, sandbox_pod_memory_mib,
    sandbox_pods_total, sandbox_pods_ready gauges.
    """
    try:
        from prometheus_client import generate_latest, CONTENT_TYPE_LATEST
        return Response(content=generate_latest(), media_type=CONTENT_TYPE_LATEST)
    except Exception as e:
        return Response(
            content=f"# prometheus_client error: {e}\n",
            media_type="text/plain; version=0.0.4",
        )


# Static Frontend Distribution Serving (Unified Single-Port Mode)
FRONTEND_DIST = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "frontend", "dist"))

@app.get("/", tags=["Root"])
def root(request: Request):
    """Root endpoint: serves frontend UI for web browsers, JSON for API/test clients."""
    accept = request.headers.get("accept", "")
    index_file = os.path.join(FRONTEND_DIST, "index.html")
    if "text/html" in accept and os.path.isfile(index_file):
        return FileResponse(index_file)
    return {
        "message": "Welcome to KubeSight API",
        "docs": "/docs",
        "health": "/health",
        "api_v1": settings.API_V1_PREFIX,
    }

if os.path.exists(FRONTEND_DIST):
    assets_dir = os.path.join(FRONTEND_DIST, "assets")
    if os.path.exists(assets_dir):
        app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    async def serve_frontend(full_path: str):
        # Do not catch API or documentation routes
        if (
            full_path.startswith("api/")
            or full_path == "api"
            or full_path.startswith("docs")
            or full_path.startswith("redoc")
            or full_path.startswith("health")
            or full_path == "openapi.json"
        ):
            return JSONResponse(status_code=404, content={"detail": "Not Found"})
        
        target_file = os.path.join(FRONTEND_DIST, full_path)
        if full_path and os.path.isfile(target_file):
            return FileResponse(target_file)
        
        index_file = os.path.join(FRONTEND_DIST, "index.html")
        if os.path.isfile(index_file):
            return FileResponse(index_file)
        return JSONResponse(status_code=404, content={"detail": "Frontend index.html not found"})
