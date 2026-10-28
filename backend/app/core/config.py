"""Application settings and runtime configuration."""
from typing import List, Optional
from pydantic import BaseModel


class Settings(BaseModel):
    PROJECT_NAME: str = "KubeSight"
    VERSION: str = "0.2.0"
    API_V1_PREFIX: str = "/api/v1"
    DEBUG: bool = True
    
    # CORS
    CORS_ORIGINS: List[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3001",
        "http://127.0.0.1:3001",
        "*"
    ]
    
    # Cluster Configuration
    TARGET_NAMESPACE: str = "kubesight-lab"
    CLUSTER_CONTEXT: str = "minikube"
    
    # Default Lab Capacity Bounds
    DEFAULT_CLUSTER_TOTAL_CPU: float = 4.0
    DEFAULT_CLUSTER_TOTAL_MEM_MIB: float = 8192.0
    
    # Observability URLs
    PROMETHEUS_URL: str = "http://127.0.0.1:9090"
    GRAFANA_URL: str = "http://127.0.0.1:3001"

    # Persistence Configuration
    PERSISTENCE_BACKEND: str = "sqlite"  # "sqlite", "postgres", or "memory"
    DATABASE_PATH: str = "data/kubesight.db"
    DATABASE_URL: Optional[str] = None


settings = Settings()
