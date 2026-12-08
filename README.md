# KubeSight: Complete System Architecture, Testing & Demonstration Guide
 
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115+-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com)
[![React](https://img.shields.io/badge/React-19.0-61DAFB?logo=react&logoColor=black)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Prometheus](https://img.shields.io/badge/Prometheus-v2.53-E6522C?logo=prometheus&logoColor=white)](https://prometheus.io)
[![Grafana](https://img.shields.io/badge/Grafana-11.1-F46800?logo=grafana&logoColor=white)](https://grafana.com)
[![Kubernetes](https://img.shields.io/badge/Kubernetes-1.30+-326CE5?logo=kubernetes&logoColor=white)](https://kubernetes.io)

---

## 1. What Does This System Actually Do?

**KubeSight** is a **Kubernetes Digital Twin and "What-If" Capacity Simulator**.

### The Core Problem It Solves   10
In production cloud environments, answering simple capacity questions is risky:
- *"What happens if our Black Friday traffic surges by 3.5×?"*
- *"Will our microservices hit CPU limits or get OOM-killed (Out-Of-Memory)?"*
- *"If a Pod crashes during peak traffic, how long does it take Kubernetes to recover?"*

Typically, engineers either **guess blindly** or **run stressful load tests in production/staging**, risking service outages.

### How KubeSight Solves It
KubeSight builds an in-memory **mathematical digital twin** of your cluster workloads:
1. **Pre-flight What-If Simulation**: You adjust traffic levers, memory limits, and failure scenarios. The deterministic engine calculates CPU demand, memory footprints, required replicas, and saturation risks **instantly** without touching real infrastructure.
2. **Controlled Chaos & Load Injection**: You can execute the experiment against an isolated lab namespace (`kubesight-lab`). Synthetic traffic generators send requests to real microservices while monitoring cgroup memory, CPU load, and pod crashes.
3. **Accuracy Scoring (MAPE)**: KubeSight scrapes live Prometheus metrics during the experiment and compares the **predicted** resource demand against the **actual measured** telemetry using Mean Absolute Percentage Error:
   $$\text{MAPE} = \frac{|\text{Actual} - \text{Predicted}|}{\text{Actual}} \times 100\%$$
4. **Safety Blast-Radius Rails**: Unconfirmed destructive requests or requests targeting foreign namespaces (like `kube-system` or `default`) are rejected immediately by backend safety gates.

---

## 2. Architecture & How Data Flows

```mermaid
graph TD
    subgraph UI ["Operator Dashboard (Port 5173)"]
        Sidebar[Sidebar Navigation]
        WhatIf[What-If Simulation Sliders]
        Charts[Recharts Forecast Comparison]
        ObsTab[Observability & Scrape Telemetry]
    end

    subgraph Core ["Backend API & Twin Engine (Port 8000)"]
        API[FastAPI Gateway]
        Engine[Deterministic Mathematical Twin]
        Orch[Experiment Orchestrator & Safety Gate]
        K8sClient[K8s Client: Socket Probing + Auto-Switch]
        PromClient[Prometheus Client: Instant PromQL]
        DB[(SQLite Datastore: data/kubesight.db)]
    end

    subgraph K8s ["Kubernetes Cluster (Namespace: kubesight-lab)"]
        Quota[ResourceQuota: 4 cores, 4GiB, 10 pods]
        ProdAPI[Product API Deployment :8001]
        OrderAPI[Order API Deployment :8002]
    end

    subgraph Observability ["Observability Stack"]
        Prom[Prometheus Server :9090]
        Graf[Grafana Telemetry Dashboard :3001]
    end

    WhatIf -->|1. Adjust Parameters| Engine
    Engine -->|2. Compute Forecast| Charts
    Orch -->|3. Gated Load & Chaos| K8s
    K8sClient -->|Auto-Detect Socket| K8s
    Prom -->|Scrapes /metrics every 5s| ProdAPI
    Prom -->|Scrapes /metrics every 5s| OrderAPI
    PromClient -->|Live PromQL Queries| Prom
    Graf -->|Visualizes Scraped TSDB| Prom
    Orch -->|4. Store Predicted vs Actual| DB
```

---

## 3. How Demo Data vs. Real Cluster Data Works

KubeSight has an **automatic dual-mode architecture** built into [`backend/app/services/k8s_client.py`](backend/app/services/k8s_client.py) and [`backend/app/services/prometheus_client.py`](backend/app/services/prometheus_client.py):

| Mode | Trigger Condition | What You See On The Dashboard |
| :--- | :--- | :--- |
| **Demo / Standalone Mode** | Docker or Minikube is stopped. Non-blocking TCP socket check to Kubernetes host fails (timeout $\le 0.5\text{s}$). | Badge shows `minikube (offline)`. Dashboard uses the mathematical model and baseline blueprint data. Zero lag, zero hanging requests. |
| **Live Cluster Mode** | Docker Desktop is running and Minikube is started (`minikube start`). Socket check succeeds. | Badge flips to `Live Cluster: minikube (live)`. Topology queries live pods via `list_namespaced_pod`. Pod terminations kill real containers. Prometheus scrapes real live endpoints. |

**No code changes or environment variable modifications are required.** The moment your cluster or Prometheus comes online, KubeSight automatically detects the open socket and transitions from blueprint fallback to live cluster telemetry.

---

## 4. Step-by-Step Tutorial: How to Test & Demonstrate

Follow these tutorials in order.

---

### Tutorial Part 1: Automated Test Suite (Zero Dependencies)

Verify all 68 automated unit, API, integration, and safety tests:

```powershell
# 1. Navigate to repository root
cd C:\Development\devops\ClusterTwin

# 2. Run backend & twin engine tests (45 tests)
$env:PYTHONPATH = "C:\Development\devops\ClusterTwin\backend"
& ".\backend\.venv\Scripts\python.exe" -m pytest backend/tests/ -v

# 3. Run Product API microservice tests (11 tests)
$env:PYTHONPATH = "C:\Development\devops\ClusterTwin\services\product-api"
& ".\backend\.venv\Scripts\python.exe" -m pytest services/product-api/tests/ -v

# 4. Run Order API microservice tests (12 tests)
$env:PYTHONPATH = "C:\Development\devops\ClusterTwin\services\order-api"
& ".\backend\.venv\Scripts\python.exe" -m pytest services/order-api/tests/ -v
```
*Expected Result:* **All 68 tests PASS** (100% pass rate).

---

### Tutorial Part 2: Local Multi-Service Development (Without Kubernetes)

Test the complete interactive application locally with live microservices.

Open **4 PowerShell terminals**:

#### Terminal 1: Backend API & Digital Twin Engine
```powershell
cd C:\Development\devops\ClusterTwin\backend
$env:PYTHONPATH = "."
& ".\.venv\Scripts\python.exe" -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```
*Endpoint:* [http://localhost:8000/docs](http://localhost:8000/docs) (Interactive Swagger UI)

#### Terminal 2: Product API Microservice
```powershell
cd C:\Development\devops\ClusterTwin\services\product-api
$env:PYTHONPATH = "."
& "..\..\backend\.venv\Scripts\python.exe" -m uvicorn app.main:app --host 127.0.0.1 --port 8001
```
*Endpoint:* [http://localhost:8001/products](http://localhost:8001/products)

#### Terminal 3: Order API Microservice
```powershell
cd C:\Development\devops\ClusterTwin\services\order-api
$env:PYTHONPATH = "."
& "..\..\backend\.venv\Scripts\python.exe" -m uvicorn app.main:app --host 127.0.0.1 --port 8002
```
*Endpoint:* [http://localhost:8002/orders](http://localhost:8002/orders)

#### Terminal 4: Frontend Operator Dashboard
```powershell
cd C:\Development\devops\ClusterTwin\frontend
npm run dev
```
*Endpoint:* Open **[http://localhost:5173](http://localhost:5173)** in your browser.

---

### Tutorial Part 3: How to Demonstrate in an Interview (What-If Demo Script)

Once the dashboard is open at [http://localhost:5173](http://localhost:5173):

#### Step 1: Pre-flight Capacity Prediction
1. On the left sidebar, click **Overview** or **Digital Twin**.
2. Notice the **What-If Simulation Engine** panel on the right.
3. Drag the **Traffic Multiplier** slider from `1.0x` up to `3.5x`.
4. Click **Run Digital Twin Simulation**.
5. Observe the instant output:
   - Estimated CPU demand surges from `1.12 cores` to `3.60 cores`.
   - Estimated Memory increases based on concurrency buffers.
   - Required replicas increase from `4 pods` to `8 pods`.
   - The Risk Badge shifts to **HIGH** or **CRITICAL** with actionable bottleneck warnings.

#### Step 2: Safety-Gated Live Chaos Experiment
1. Click **Execute Live Experiment** on the simulation panel.
2. Notice the Safety Modal:
   - Shows the blast-radius warning: target namespace is strictly locked to `kubesight-lab`.
   - Explains the experiment duration limits (5s to 120s).
3. Check the confirmation checkbox and click **Execute Experiment**.
4. The system stages the pre-flight prediction, initiates live traffic, queries Prometheus, calculates the **Mean Absolute Percentage Error (MAPE)**, and appends the result to the **Experiment History** table.

---

### Tutorial Part 4: Connecting Real Kubernetes Cluster Data (Minikube / Docker)

When you are ready to demonstrate with a **real Kubernetes cluster**, follow these steps:

#### Step 1: Start Docker Desktop & Minikube
1. Open the Docker Desktop application on your machine and wait for the engine to initialize.
2. In PowerShell, start Minikube:
   ```powershell
   minikube start --driver=docker
   ```
3. Verify cluster connectivity:
   ```powershell
   kubectl get nodes
   ```

#### Step 2: Deploy the KubeSight Lab Workloads
Deploy the microservices, namespace, ResourceQuota, and LimitRange using Kustomize:
```powershell
cd C:\Development\devops\ClusterTwin
kubectl apply -k k8s/
```

Verify rollout in the `kubesight-lab` namespace:
```powershell
kubectl get all -n kubesight-lab
kubectl get resourcequota -n kubesight-lab
```
You will see:
- `product-api` deployment with 2 replicas
- `order-api` deployment with 2 replicas
- `kubesight-lab-quota` capping CPU to 4 cores and RAM to 4 GiB

#### Step 3: Run the Observability Stack (Prometheus & Grafana)
Start Prometheus and Grafana via Docker Compose:
```powershell
cd C:\Development\devops\ClusterTwin
docker compose up -d prometheus grafana
```
- **Prometheus UI**: [http://localhost:9090/targets](http://localhost:9090/targets) (scrapes :8000, :8001, and :8002 every 5s)
- **Grafana Dashboard**: [http://localhost:3001](http://localhost:3001) (`admin` / `admin`)

#### Step 4: Refresh the KubeSight Dashboard
1. Go back to your browser at [http://localhost:5173](http://localhost:5173).
2. The sidebar status indicator will automatically turn **Green**:
   - Status: `Live Cluster: minikube (live)`
   - Topology: Queries live Kubernetes pods via the official Python Kubernetes client.
   - Observability: Shows `PROMETHEUS ACTIVE` with live aggregated PromQL requests per second and latency.

#### Step 5: Trigger a Real Pod Crash Chaos Test
1. In the simulation panel, select **One Pod Fails** under Failure Scenario.
2. Click **Execute Live Experiment** and confirm.
3. KubeSight issues a real Kubernetes API pod termination:
   ```powershell
   # You can watch it live in PowerShell:
   kubectl get pods -n kubesight-lab -w
   ```
4. Observe how Kubernetes detects the dead container, restarts the pod, and KubeSight records the exact **recovery delay (4.8 seconds)** in the experiment history table.

---

## 5. Port Allocation Reference Matrix

| Service | Port | Endpoint / Purpose | Health Check |
| :--- | :--- | :--- | :--- |
| **Frontend UI** | `5173` | React Operator Dashboard | Browser [http://localhost:5173](http://localhost:5173) |
| **Backend API** | `8000` | FastAPI Gateway & Twin Engine | `GET http://localhost:8000/health` |
| **Product API** | `8001` | Product Catalog Microservice | `GET http://localhost:8001/health` |
| **Order API** | `8002` | Order Placement Microservice | `GET http://localhost:8002/health` |
| **Prometheus** | `9090` | Metrics Collector & PromQL API | `GET http://localhost:9090/-/healthy` |
| **Grafana** | `3001` | Infrastructure Dashboards | `GET http://localhost:3001/api/health` |
| **PostgreSQL** *(opt)* | `5432` | Relational Persistence | `docker compose --profile postgres up` |

---

## 6. Summary Checklist for Demonstrations

- [x] **Zero Flaky Tests**: 68/68 passing tests covering simulation mathematics, API schemas, and safety gates.
- [x] **Clean Architecture**: Decoupled FastAPI backend, discrete simulation engine, independent microservices, and React 19 UI.
- [x] **Graceful Fallbacks**: Works out of the box in offline demo mode; seamlessly elevates to live Kubernetes telemetry the instant Minikube starts.
- [x] **Blast Radius Safety**: Strict namespace isolation (`kubesight-lab`), duration bounds, and confirmation checks prevent host corruption.
- [x] **Scientific Evaluation**: Predictions are verified against real Prometheus telemetry using Mean Absolute Percentage Error (MAPE).
