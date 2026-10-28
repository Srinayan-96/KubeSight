import os
from pydantic import BaseModel


class Settings(BaseModel):
    SERVICE_NAME: str = os.getenv("SERVICE_NAME", "order-api")
    VERSION: str = "1.0.0"
    HOST: str = os.getenv("HOST", "0.0.0.0")
    PORT: int = int(os.getenv("PORT", "8002"))
    LOG_LEVEL: str = os.getenv("LOG_LEVEL", "INFO")
    
    # Inter-service communication
    PRODUCT_API_URL: str = os.getenv("PRODUCT_API_URL", "http://localhost:8001")
    
    # Workload Safety Bounds
    MAX_CPU_DURATION_SECONDS: float = 30.0
    MAX_MEMORY_ALLOCATION_MIB: int = 256
    MAX_WORKLOAD_DURATION_SECONDS: float = 60.0


settings = Settings()
