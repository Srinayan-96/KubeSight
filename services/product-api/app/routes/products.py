from typing import List, Optional
from fastapi import APIRouter, HTTPException, Query, status
from pydantic import BaseModel, Field
from app.config import settings
from app.metrics import CATALOG_PRODUCTS_TOTAL
from app.routes.workload import check_and_apply_simulated_failure

router = APIRouter(prefix="/products", tags=["Products"])


class ProductBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    category: str = Field(..., min_length=1, max_length=50)
    price: float = Field(..., gt=0.0)
    stock: int = Field(..., ge=0)
    description: Optional[str] = None


class ProductCreate(ProductBase):
    pass


class Product(ProductBase):
    id: int


# Default catalog items for testing and simulation
_products_db = [
    Product(id=1, name="Kubernetes Cluster Node", category="compute", price=450.00, stock=12, description="Dedicated 16-core cloud worker node"),
    Product(id=2, name="High-Performance SSD Storage", category="storage", price=120.00, stock=45, description="1TB NVMe volume for stateful workloads"),
    Product(id=3, name="Load Balancer Ingress Pass", category="network", price=85.00, stock=30, description="Global external load balancer with SSL offloading"),
    Product(id=4, name="Telemetry Exporter Appliance", category="observability", price=60.00, stock=80, description="Managed Prometheus and OTEL collector sidecar"),
]

# Initialize gauge
CATALOG_PRODUCTS_TOTAL.labels(service=settings.SERVICE_NAME).set(len(_products_db))


@router.get("", response_model=List[Product], summary="List Catalog Products")
def list_products(
    category: Optional[str] = Query(None, description="Filter by category"),
    min_price: Optional[float] = Query(None, ge=0.0, description="Filter by minimum price"),
):
    """Retrieve catalog products with optional filtering."""
    check_and_apply_simulated_failure()
    results = _products_db
    if category:
        results = [p for p in results if p.category.lower() == category.lower()]
    if min_price is not None:
        results = [p for p in results if p.price >= min_price]
    return results


@router.get("/{product_id}", response_model=Product, summary="Get Product by ID")
def get_product(product_id: int):
    """Retrieve a single product by its unique ID."""
    check_and_apply_simulated_failure()
    for product in _products_db:
        if product.id == product_id:
            return product
    raise HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail=f"Product with ID {product_id} not found in catalog",
    )


@router.post("", response_model=Product, status_code=status.HTTP_201_CREATED, summary="Create Product")
def create_product(product_in: ProductCreate):
    """Add a new product to the catalog."""
    check_and_apply_simulated_failure()
    new_id = max([p.id for p in _products_db], default=0) + 1
    new_product = Product(
        id=new_id,
        name=product_in.name,
        category=product_in.category,
        price=product_in.price,
        stock=product_in.stock,
        description=product_in.description,
    )
    _products_db.append(new_product)
    CATALOG_PRODUCTS_TOTAL.labels(service=settings.SERVICE_NAME).set(len(_products_db))
    return new_product
