import time
from typing import List, Optional
import httpx
from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, Field
from app.config import settings
from app.metrics import ORDERS_PLACED_TOTAL, ORDER_REVENUE_TOTAL
from app.routes.workload import check_and_apply_simulated_failure

router = APIRouter(prefix="/orders", tags=["Orders"])


class OrderCreate(BaseModel):
    product_id: int = Field(..., gt=0, description="Catalog product ID to purchase")
    quantity: int = Field(1, ge=1, le=100, description="Quantity of items")
    customer_id: str = Field(..., min_length=1, max_length=50, description="Unique customer ID")


class Order(BaseModel):
    id: int
    product_id: int
    product_name: str
    unit_price: float
    quantity: int
    total_price: float
    customer_id: str
    status: str
    created_at: float


# In-memory orders datastore
_orders_db: List[Order] = [
    Order(
        id=1,
        product_id=1,
        product_name="Kubernetes Cluster Node",
        unit_price=450.00,
        quantity=2,
        total_price=900.00,
        customer_id="cust-enterprise-01",
        status="confirmed",
        created_at=time.time() - 3600,
    ),
    Order(
        id=2,
        product_id=2,
        product_name="High-Performance SSD Storage",
        unit_price=120.00,
        quantity=4,
        total_price=480.00,
        customer_id="cust-devops-02",
        status="confirmed",
        created_at=time.time() - 1800,
    ),
]


async def _resolve_product_details(product_id: int):
    """Queries Product API to resolve item metadata, with graceful offline fallback."""
    url = f"{settings.PRODUCT_API_URL.rstrip('/')}/products/{product_id}"
    try:
        async with httpx.AsyncClient(timeout=2.0) as client:
            resp = await client.get(url)
            if resp.status_code == 200:
                data = resp.json()
                return data["name"], float(data["price"]), "confirmed"
            elif resp.status_code == 404:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Product ID {product_id} not found in catalog",
                )
    except httpx.RequestError:
        # Graceful fallback when Product API microservice is disconnected
        pass
    
    # Standard fallback defaults for standalone or offline operation
    fallback_catalog = {
        1: ("Kubernetes Cluster Node", 450.00),
        2: ("High-Performance SSD Storage", 120.00),
        3: ("Load Balancer Ingress Pass", 85.00),
        4: ("Telemetry Exporter Appliance", 60.00),
    }
    if product_id in fallback_catalog:
        name, price = fallback_catalog[product_id]
        return name, price, "confirmed_offline"
    
    return f"Generic Product #{product_id}", 99.99, "confirmed_offline"


@router.get("", response_model=List[Order], summary="List Orders")
def list_orders(customer_id: Optional[str] = None):
    """Retrieve all placed orders with optional customer filtering."""
    check_and_apply_simulated_failure()
    if customer_id:
        return [o for o in _orders_db if o.customer_id == customer_id]
    return _orders_db


@router.get("/{order_id}", response_model=Order, summary="Get Order by ID")
def get_order(order_id: int):
    """Retrieve details for a single order by ID."""
    check_and_apply_simulated_failure()
    for o in _orders_db:
        if o.id == order_id:
            return o
    raise HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail=f"Order with ID {order_id} not found",
    )


@router.post("", response_model=Order, status_code=status.HTTP_201_CREATED, summary="Create New Order")
async def create_order(order_in: OrderCreate):
    """Places a new order, validating against Product API and recording metrics."""
    check_and_apply_simulated_failure()
    
    prod_name, unit_price, order_status = await _resolve_product_details(order_in.product_id)
    total_price = round(unit_price * order_in.quantity, 2)
    
    new_id = max([o.id for o in _orders_db], default=0) + 1
    new_order = Order(
        id=new_id,
        product_id=order_in.product_id,
        product_name=prod_name,
        unit_price=unit_price,
        quantity=order_in.quantity,
        total_price=total_price,
        customer_id=order_in.customer_id,
        status=order_status,
        created_at=time.time(),
    )
    _orders_db.append(new_order)
    
    # Record business Prometheus telemetry
    ORDERS_PLACED_TOTAL.labels(service=settings.SERVICE_NAME, status=order_status).inc()
    ORDER_REVENUE_TOTAL.labels(service=settings.SERVICE_NAME).inc(total_price)
    
    return new_order

