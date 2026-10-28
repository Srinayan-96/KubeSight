"""Experiments API endpoints for execution and comparative results."""
from typing import List
from fastapi import APIRouter, HTTPException, status
from app.schemas.experiment import (
    ExperimentRecord,
    ExperimentExecuteRequest,
    ExperimentResponse,
)
from app.services.experiment_orchestrator import experiment_orchestrator
from app.services.persistence import store

router = APIRouter()


@router.post("", response_model=ExperimentResponse, status_code=status.HTTP_201_CREATED, summary="Execute Controlled Experiment")
def execute_experiment(req: ExperimentExecuteRequest):
    """Stages a controlled experiment with safety guards and namespace quotas."""
    try:
        return experiment_orchestrator.execute_experiment(req)
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e)
        )


@router.get("", response_model=List[ExperimentRecord], summary="List Experiment History")
def list_experiments():
    """Returns chronological experiment records with forecast error metrics."""
    return store.list_experiments()


@router.get("/{experiment_id}", response_model=ExperimentRecord, summary="Get Experiment Record")
def get_experiment(experiment_id: str):
    """Retrieves a specific experiment record by ID."""
    exp = store.get_experiment(experiment_id)
    if not exp:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Experiment '{experiment_id}' not found."
        )
    return exp
