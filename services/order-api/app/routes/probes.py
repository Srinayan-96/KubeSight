import time
from fastapi import APIRouter, status
from fastapi.responses import JSONResponse
from app.config import settings

router = APIRouter(tags=["Probes"])

_start_time = time.time()
_is_ready = True


@router.get("/health", summary="Liveness Probe")
def health():
    """Kubernetes liveness probe: indicates if the application container is running."""
    return {
        "status": "healthy",
        "service": settings.SERVICE_NAME,
        "version": settings.VERSION,
        "uptime_seconds": round(time.time() - _start_time, 2),
    }


@router.get("/ready", summary="Readiness Probe")
def ready():
    """Kubernetes readiness probe: indicates if the application is ready to accept traffic."""
    if not _is_ready:
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content={
                "status": "not_ready",
                "service": settings.SERVICE_NAME,
                "reason": "Simulated unreadiness condition active",
            },
        )
    return {
        "status": "ready",
        "service": settings.SERVICE_NAME,
        "version": settings.VERSION,
    }


@router.post("/ready/toggle", summary="Toggle Readiness for Chaos Testing")
def toggle_ready():
    """Flips readiness state between ready and not_ready for testing pod recovery."""
    global _is_ready
    _is_ready = not _is_ready
    return {
        "service": settings.SERVICE_NAME,
        "is_ready": _is_ready,
        "status": "ready" if _is_ready else "not_ready",
    }
