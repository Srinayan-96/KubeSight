import asyncio
import gc
import math
import time
import uuid
from typing import Dict, Any, List
from fastapi import APIRouter, HTTPException, BackgroundTasks, status
from pydantic import BaseModel, Field
from app.config import settings
from app.metrics import ACTIVE_CPU_WORKERS, ALLOCATED_MEMORY_BYTES

router = APIRouter(prefix="/workload", tags=["Workload Levers"])

# State tracking for ongoing workloads
_active_allocations: Dict[str, bytearray] = {}
_active_cpu_tasks: int = 0
_failure_counter: int = 0


class CPUWorkloadRequest(BaseModel):
    duration_seconds: float = Field(
        ...,
        ge=0.1,
        le=settings.MAX_CPU_DURATION_SECONDS,
        description=f"Duration of CPU churn in seconds (max {settings.MAX_CPU_DURATION_SECONDS}s)",
    )
    intensity: float = Field(
        0.8,
        ge=0.1,
        le=1.0,
        description="CPU burn intensity factor (0.1 to 1.0)",
    )


class MemoryWorkloadRequest(BaseModel):
    size_mib: int = Field(
        ...,
        ge=1,
        le=settings.MAX_MEMORY_ALLOCATION_MIB,
        description=f"Simulated memory allocation in MiB (max {settings.MAX_MEMORY_ALLOCATION_MIB} MiB)",
    )
    duration_seconds: float = Field(
        ...,
        ge=0.5,
        le=settings.MAX_WORKLOAD_DURATION_SECONDS,
        description=f"Retention time in seconds before release (max {settings.MAX_WORKLOAD_DURATION_SECONDS}s)",
    )


class FailureSimulationRequest(BaseModel):
    error_count: int = Field(
        ...,
        ge=1,
        le=50,
        description="Number of subsequent requests to fail with HTTP error",
    )
    status_code: int = Field(
        500,
        ge=400,
        le=599,
        description="HTTP status code to return during simulated failure",
    )


def _cpu_worker(duration_seconds: float, intensity: float):
    """Executes safe, bounded CPU cycles without blocking the main event loop."""
    global _active_cpu_tasks
    _active_cpu_tasks += 1
    ACTIVE_CPU_WORKERS.labels(service=settings.SERVICE_NAME).set(_active_cpu_tasks)
    try:
        end_time = time.time() + duration_seconds
        while time.time() < end_time:
            # Active computation chunk
            chunk_end = time.time() + (0.05 * intensity)
            val = 0.0
            while time.time() < chunk_end:
                val += math.sqrt(12345.6789)
            # Brief sleep to respect intensity ratio and prevent complete starvation
            rest = 0.05 * (1.0 - intensity)
            if rest > 0:
                time.sleep(rest)
    finally:
        _active_cpu_tasks = max(0, _active_cpu_tasks - 1)
        ACTIVE_CPU_WORKERS.labels(service=settings.SERVICE_NAME).set(_active_cpu_tasks)


async def _memory_holder(alloc_id: str, size_mib: int, duration_seconds: float):
    """Retains allocated byte buffer for the requested duration, then safely releases."""
    try:
        # Allocate bytes
        _active_allocations[alloc_id] = bytearray(size_mib * 1024 * 1024)
        total_allocated = sum(len(b) for b in _active_allocations.values())
        ALLOCATED_MEMORY_BYTES.labels(service=settings.SERVICE_NAME).set(total_allocated)
        
        await asyncio.sleep(duration_seconds)
    finally:
        if alloc_id in _active_allocations:
            del _active_allocations[alloc_id]
        total_allocated = sum(len(b) for b in _active_allocations.values())
        ALLOCATED_MEMORY_BYTES.labels(service=settings.SERVICE_NAME).set(total_allocated)
        gc.collect()


@router.post("/cpu", summary="Trigger Safe Bounded CPU Stress")
async def trigger_cpu_workload(req: CPUWorkloadRequest, background_tasks: BackgroundTasks):
    """Spins a controlled background CPU load within strict time and intensity bounds."""
    task_id = str(uuid.uuid4())[:8]
    background_tasks.add_task(_cpu_worker, req.duration_seconds, req.intensity)
    return {
        "status": "cpu_workload_scheduled",
        "task_id": task_id,
        "service": settings.SERVICE_NAME,
        "duration_seconds": req.duration_seconds,
        "intensity": req.intensity,
        "active_cpu_tasks": _active_cpu_tasks + 1,
    }


@router.post("/memory", summary="Trigger Safe Bounded Memory Stress")
async def trigger_memory_workload(req: MemoryWorkloadRequest):
    """Allocates a controlled memory buffer, holds it for duration, and safely reclaims."""
    alloc_id = str(uuid.uuid4())[:8]
    # Launch async holder task
    asyncio.create_task(_memory_holder(alloc_id, req.size_mib, req.duration_seconds))
    return {
        "status": "memory_workload_active",
        "allocation_id": alloc_id,
        "service": settings.SERVICE_NAME,
        "size_mib": req.size_mib,
        "duration_seconds": req.duration_seconds,
        "retained_until": round(time.time() + req.duration_seconds, 2),
    }


@router.post("/simulate-failure", summary="Simulate Transient Service Failure")
def simulate_failure(req: FailureSimulationRequest):
    """Arms the service to fail the next N requests with the specified status code."""
    global _failure_counter
    _failure_counter = req.error_count
    return {
        "status": "failure_simulation_armed",
        "service": settings.SERVICE_NAME,
        "error_count_remaining": _failure_counter,
        "status_code": req.status_code,
    }


@router.get("/status", summary="Current Workload Status")
def get_workload_status():
    """Returns telemetry on currently active CPU, memory, and failure workloads."""
    total_bytes = sum(len(b) for b in _active_allocations.values())
    return {
        "service": settings.SERVICE_NAME,
        "active_cpu_tasks": _active_cpu_tasks,
        "active_memory_allocations_count": len(_active_allocations),
        "total_simulated_memory_mib": round(total_bytes / (1024 * 1024), 2),
        "simulated_failure_remaining": _failure_counter,
    }


def check_and_apply_simulated_failure():
    """Helper invoked by route handlers to trigger injected failures."""
    global _failure_counter
    if _failure_counter > 0:
        _failure_counter -= 1
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Injected transient chaos failure (ClusterTwin Experiment)",
        )
