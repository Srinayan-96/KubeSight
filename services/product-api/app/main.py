from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.config import settings
from app.metrics import PrometheusMiddleware, get_metrics_response
from app.routes import probes, products, workload

app = FastAPI(
    title="Product API Service",
    description="ClusterTwin Test Microservice — Catalog & Pricing with Experiment Workload Levers",
    version=settings.VERSION,
    docs_url="/docs",
    redoc_url="/redoc",
)

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Prometheus Metrics Middleware
app.add_middleware(PrometheusMiddleware, service_name=settings.SERVICE_NAME)

# Routers
app.include_router(probes.router)
app.include_router(products.router)
app.include_router(workload.router)


@app.get("/metrics", summary="Prometheus Metrics Scrape Endpoint", tags=["Observability"])
def metrics():
    """Returns standard Prometheus formatted metrics for scrapers."""
    return get_metrics_response()


@app.get("/", summary="Root Discovery", tags=["Discovery"])
def root():
    return {
        "service": settings.SERVICE_NAME,
        "version": settings.VERSION,
        "docs": "/docs",
        "health": "/health",
        "ready": "/ready",
        "metrics": "/metrics",
        "catalog": "/products",
        "workload_status": "/workload/status",
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host=settings.HOST, port=settings.PORT, reload=False)
