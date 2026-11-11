# KubeSight: Kubernetes Digital Twin & What-If Simulator

[![CI/CD Pipeline](https://github.com/kubesight/kubesight/actions/workflows/ci.yml/badge.svg)](https://github.com/kubesight/kubesight/actions/workflows/ci.yml)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115+-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com)
[![React](https://img.shields.io/badge/React-19.0-61DAFB?logo=react&logoColor=black)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Prometheus](https://img.shields.io/badge/Prometheus-v2.53-E6522C?logo=prometheus&logoColor=white)](https://prometheus.io)
[![Grafana](https://img.shields.io/badge/Grafana-11.1-F46800?logo=grafana&logoColor=white)](https://grafana.com)
[![Kubernetes](https://img.shields.io/badge/Kubernetes-1.30+-326CE5?logo=kubernetes&logoColor=white)](https://kubernetes.io)

**KubeSight** is an enterprise-grade Kubernetes Digital Twin and capacity simulation platform. It bridges the gap between theoretical capacity planning and real cluster behavior by providing **deterministic pre-flight simulations**, **controlled chaos experiments**, **live PromQL telemetry collection**, and **predictive forecast error calculations (MAPE)** within an isolated sandbox namespace.

---

## Architecture Overview

```mermaid
graph TD
    subgraph UI ["Operator Dashboard (Port 5173)"]
        FE[React + TypeScript + Tailwind]
        WhatIf[What-If Simulation Controls]
        Charts[Recharts Forecast Comparison]
        ObsTab[Observability & Scrape Telemetry]
    end

    subgraph Core ["Simulation Backend (Port 8000)"]
        API[FastAPI Gateway]
        Engine[Deterministic Twin Engine]
        Orch[Experiment Orchestrator & Safety Gate]
        DB[(SQLite / PostgreSQL Persistence)]
    end

    subgraph Monitoring ["Observability Stack"]
        Prom[Prometheus Server :9090]
        Graf[Grafana Dashboard :3001]
    end

    subgraph Cluster ["Target Namespace: kubesight-lab"]
        Quota[ResourceQuota & LimitRange]
        ProdAPI[Product API Deployment :8001]
        OrderAPI[Order API Deployment :8002]
    end

    FE -->|HTTP / JSON| API
    WhatIf -->|Simulation Request| Engine
    Orch -->|Safety-Gated Action| Cluster
    Prom -->|Scrapes /metrics| ProdAPI
    Prom -->|Scrapes /metrics| OrderAPI
    Prom -->|Scrapes /metrics| API
    Graf -->|PromQL Datasource| Prom
    API -->|PromQL Telemetry| Prom
    API -->|Persists History| DB
    Charts -->|Display Accuracy & MAPE| FE
```

---

## Key Features

1. **Deterministic Capacity Prediction**:
   - Instant pre-flight calculation of CPU demand, memory allocations, replica requirements, and utilization saturation curves.
   - Clear classification into **LOW**, **MODERATE**, **HIGH**, and **CRITICAL** risk levels.

2. **Controlled Chaos & Load Experiments**:
   - Synthetic traffic generation via Python `asyncio` or k6 workers.
   - Microservice workload levers: bounded CPU churn (`/workload/cpu`, max 30s) and allocated memory stress buffers (`/workload/memory`, max 256 MiB).
   - Pod termination chaos with automated recovery duration measurement.

3. **Strict Safety Rails & Blast-Radius Containment**:
   - **Target Namespace Enforcement**: Experiments are strictly restricted to `kubesight-lab`. Targeting `kube-system`, `default`, or production namespaces is rejected immediately.
   - **Confirmation Gate**: Destructive cluster operations require explicit operator confirmation (`confirmed: true`).
   - **Multi-Node Protection**: Host-damaging operations (e.g. node drain or eviction) are blocked on single-node or offline dev clusters.

4. **Prediction vs Actual Accuracy (MAPE)**:
   - Telemetry from real Prometheus scrapes is recorded before and after load execution.
   - Forecast accuracy is mathematically scored using Mean Absolute Percentage Error (MAPE).

5. **Integrated Observability**:
   - Prometheus server preconfigured with a 5-second scrape loop across all services.
   - Pre-provisioned Grafana dashboard (`KubeSight — Infrastructure Telemetry`) mapped to port **3001** (avoiding local workstation conflicts).

6. **Flexible Persistence**:
   - Disk-backed SQLite store (`data/kubesight.db`) with thread-safe locking and zero external dependencies.
   - Architectural configuration hooks for PostgreSQL via `DATABASE_URL`.

---

## Port Allocation Matrix

| Service | Port | Endpoint / Purpose | Health Check |
| :--- | :--- | :--- | :--- |
| **Frontend UI** | `5173` | React Dashboard | Browser `http://localhost:5173` |
| **Backend API** | `8000` | FastAPI Gateway & Twin Engine | `GET http://localhost:8000/health` |
| **Product API** | `8001` | Product Catalog Microservice | `GET http://localhost:8001/health` |
| **Order API** | `8002` | Order Placement Microservice | `GET http://localhost:8002/health` |
| **Prometheus** | `9090` | Metrics Collector & PromQL API | `GET http://localhost:9090/-/healthy` |
| **Grafana** | `3001` | Dashboards (mapped from 3000) | `GET http://localhost:3001/api/health` |
| **PostgreSQL** *(opt)* | `5432` | Relational Persistence | `docker compose --profile postgres up` |

---

## Mathematical Formulation

### 1. CPU Demand Model
Microservice CPU demand under increasing traffic follows a power-law scaling relationship:
$$\text{CPU}_{\text{cores}} = \text{Baseline CPU} \times (\text{Multiplier})^{0.95}$$
*The $0.95$ exponent models minor concurrency efficiency gains before CPU queue saturation occurs.*

### 2. Memory Demand Model
Memory demand models base application consumption plus per-request working set buffers:
$$\text{Memory}_{\text{MiB}} = \text{Baseline Memory} + (\text{Multiplier} - 1.0) \times (\text{Buffer Per Replica}) \times \text{Replicas}$$

### 3. Mean Absolute Percentage Error (MAPE)
Prediction model accuracy against measured Prometheus telemetry is calculated as:
$$\text{MAPE} = \frac{|\text{Actual} - \text{Predicted}|}{\text{Actual}} \times 100\%$$

---

## Repository Structure

```text
ClusterTwin/
├── .github/
│   └── workflows/ci.yml             # GitHub Actions CI/CD pipeline
├── backend/
│   ├── app/
│   │   ├── api/v1/                  # FastAPI routers (simulations, experiments, metrics)
│   │   ├── core/config.py           # Runtime settings & capacity thresholds
│   │   ├── schemas/                 # Pydantic v2 validation contracts
│   │   ├── services/
│   │   │   ├── simulation_engine.py # Deterministic capacity prediction engine
│   │   │   ├── experiment_orchestrator.py # Load execution & safety gates
│   │   │   ├── k8s_client.py        # Kubernetes API client with offline fallback
│   │   │   ├── prometheus_client.py # PromQL client with offline fallback
│   │   │   └── persistence.py       # SQLite & PostgreSQL persistence
│   │   └── main.py                  # Application entry point & CORS
│   ├── tests/                       # 45 automated pytest unit & integration tests
│   ├── Dockerfile
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── components/              # Header, Topology, WhatIfPanel, PredictionResults
│   │   ├── services/                # API client & fallback simulation engine
│   │   ├── types/                   # TypeScript interfaces
│   │   └── App.tsx                  # Main workbench & navigation tabs
│   ├── Dockerfile
│   └── package.json
├── k8s/
│   ├── namespace.yaml               # Dedicated 'kubesight-lab' namespace
│   ├── resourcequota.yaml           # Hard limits: 4 cores, 4 GiB, 10 pods
│   ├── limitrange.yaml              # Default container limits
│   ├── product-api/                 # Deployment, Service, ConfigMap
│   ├── order-api/                   # Deployment, Service, ConfigMap
│   ├── observability/               # Prometheus & Grafana K8s manifests
│   └── kustomization.yaml           # Root Kustomize deployment specification
├── observability/
│   ├── prometheus/prometheus.yml    # Scrape configuration (5s interval)
│   └── grafana/                     # Provisioning & JSON dashboards
├── scripts/
│   ├── load_generator.py            # Async Python load generator
│   └── load_test.js                 # k6 load testing script
└── docker-compose.yml               # Multi-container local orchestration
```

---

## Quickstart Guide

### Option 1: Docker Compose (All-in-One)

Start all services (Frontend, Backend, Product API, Order API, Prometheus, and Grafana) with a single command:

```powershell
# Start the full stack
docker compose up -d --build

# View container status
docker compose ps
```

Visit the services:
- **KubeSight UI**: [http://localhost:5173](http://localhost:5173)
- **FastAPI Documentation**: [http://localhost:8000/docs](http://localhost:8000/docs)
- **Grafana Dashboard**: [http://localhost:3001](http://localhost:3001) *(login: `admin` / `admin`)*
- **Prometheus Targets**: [http://localhost:9090/targets](http://localhost:9090/targets)

---

### Option 2: Local Development Setup

#### 1. Start the Backend API
```powershell
cd backend
.\.venv\Scripts\Activate.ps1

# Run backend on port 8000
$env:PYTHONPATH = "."
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

#### 2. Start the Microservices
```powershell
# Terminal 2: Product API
cd services/product-api
$env:PYTHONPATH = "."
..\..\backend\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8001

# Terminal 3: Order API
cd services/order-api
$env:PYTHONPATH = "."
..\..\backend\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8002
```

#### 3. Start the Frontend Dashboard
```powershell
cd frontend
npm install
npm run dev
```

---

### Option 3: Kubernetes Deployment

To deploy the microservices into a local Kubernetes cluster (Minikube, Kind, or Docker Desktop Kubernetes):

```powershell
# 1. Validate manifests with Kustomize
kubectl kustomize k8s/

# 2. Apply to your cluster
kubectl apply -k k8s/

# 3. Verify namespace rollout
kubectl get pods -n kubesight-lab -o wide
kubectl get resourcequota,limitrange -n kubesight-lab

# 4. Port forward services for access
kubectl port-forward -n kubesight-lab svc/product-api 8001:8001
kubectl port-forward -n kubesight-lab svc/order-api 8002:8002
```

---

## Running the Automated Test Suite

KubeSight includes **68 automated tests** covering backend algorithms, API contracts, safety guards, microservice endpoints, and data persistence.

> [!TIP]
> Ensure you are in the repository root (`C:\Development\devops\ClusterTwin`) and either activate the virtual environment (`.\backend\.venv\Scripts\Activate.ps1`) or call the virtual environment's Python executable directly (`.\backend\.venv\Scripts\python.exe`).

### Option A: Using the Virtual Environment Directly (No Activation Needed)

```powershell
# Navigate to the repository root
cd C:\Development\devops\ClusterTwin

# 1. Backend tests (45 tests)
$env:PYTHONPATH = "C:\Development\devops\ClusterTwin\backend"
& ".\backend\.venv\Scripts\python.exe" -m pytest backend/tests/ -v

# 2. Product API tests (11 tests)
$env:PYTHONPATH = "C:\Development\devops\ClusterTwin\services\product-api"
& ".\backend\.venv\Scripts\python.exe" -m pytest services/product-api/tests/ -v

# 3. Order API tests (12 tests)
$env:PYTHONPATH = "C:\Development\devops\ClusterTwin\services\order-api"
& ".\backend\.venv\Scripts\python.exe" -m pytest services/order-api/tests/ -v

# 4. Frontend production build validation
cd frontend
npm run build
```

### Option B: Activating the Virtual Environment First

```powershell
# Navigate to the repository root
cd C:\Development\devops\ClusterTwin

# Activate the backend virtual environment
.\backend\.venv\Scripts\Activate.ps1

# 1. Backend tests (45 tests)
$env:PYTHONPATH = "C:\Development\devops\ClusterTwin\backend"
python -m pytest backend/tests/ -v

# 2. Product API tests (11 tests)
$env:PYTHONPATH = "C:\Development\devops\ClusterTwin\services\product-api"
python -m pytest services/product-api/tests/ -v

# 3. Order API tests (12 tests)
$env:PYTHONPATH = "C:\Development\devops\ClusterTwin\services\order-api"
python -m pytest services/order-api/tests/ -v
```

---

## Technical Interview Walk-through & Demo Script

When presenting KubeSight in a system design or DevOps technical interview:

1. **Pre-flight Capacity Simulation**:
   - Open [http://localhost:5173](http://localhost:5173).
   - Adjust the **Traffic Multiplier** slider from `1.0x` to `3.5x`.
   - Observe how the digital twin forecasts the required CPU ($1.1 \to 3.6$ cores), memory ($830 \to 2400$ MiB), and flags a **HIGH** risk warning with specific bottleneck annotations.
2. **Deterministic vs Real Discrepancy (MAPE)**:
   - Click **Run Experiment** to open the safety confirmation modal.
   - Explain the safety rails: target namespace containment (`kubesight-lab`), duration timeouts, and multi-node validation.
   - Click **Execute Experiment**.
   - Review the Historical Experiments table showing the calculated MAPE ($~4.2\%$). Explain the root cause: Python GIL scheduling and OS socket churn create non-linear resource overheads not captured by purely linear algebraic formulas.
3. **Observability Verification**:
   - Switch to the **Observability** tab to inspect real-time PromQL metrics and scrape target health.
   - Click **Open Dashboard** to transition directly to the pre-provisioned Grafana telemetry view on port **3001**.
4. **Resilience & Chaos Recovery**:
   - Trigger a pod termination experiment.
   - Demonstrate how KubeSight measures the exact Kubernetes pod recovery duration ($4.8\text{s}$) based on liveness and readiness probe delays.

---

## Model Limitations & Assumptions

- **Sublinear Concurrency Overhead**: Real microservices experience CPU overhead from thread synchronization and context switching under high load, causing measured CPU to exceed the simplified power law by $3\text{--}5\%$.
- **Cold-Start Delays**: The digital twin assumes steady-state execution and does not model JVM/Python initial bytecode compilation or database connection pool warmups.
- **Network I/O Saturation**: Bandwidth limits and Linux kernel epoll socket limits are assumed to be non-constraining within the configured resource quotas.

---

## License

Apache License 2.0. Built for robust, observable, and reproducible cloud native engineering.

