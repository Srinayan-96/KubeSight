"""Simulations API endpoints for What-If scenario forecasting."""
from typing import List
from fastapi import APIRouter, HTTPException, status
from app.schemas.simulation import SimulationRequest, SimulationResponse
from app.services.simulation_engine import SimulationEngine
from app.services.persistence import store

router = APIRouter()


@router.post("", response_model=SimulationResponse, status_code=status.HTTP_201_CREATED, summary="Run Digital Twin Simulation")
def create_simulation(req: SimulationRequest):
    """Calculates deterministic resource forecast and risk levels based on What-If parameters."""
    prediction = SimulationEngine.calculate_prediction(req)
    store.save_simulation(prediction)
    return prediction


@router.get("", response_model=List[SimulationResponse], summary="List Past Simulations")
def list_simulations():
    """Returns all simulations calculated during the runtime session."""
    return store.list_simulations()


@router.get("/{simulation_id}", response_model=SimulationResponse, summary="Get Simulation by ID")
def get_simulation(simulation_id: str):
    """Retrieves a specific simulation result by ID."""
    sim = store.get_simulation(simulation_id)
    if not sim:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Simulation with ID '{simulation_id}' not found."
        )
    return sim
