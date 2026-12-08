"""API Router for Workload Testing and Sandbox Lifecycles.

Endpoints:
- POST /api/v1/workload/validate: Validates custom YAML (linting + dry-run)
- POST /api/v1/workload/deploy (and /deploy-sandbox): Creates isolated Minikube namespace and deploys manifest
- POST /api/v1/workload/test (and /stress-sandbox): Runs real in-cluster load test (hey) or pod failure test
- DELETE /api/v1/workload/teardown (and /teardown-sandbox): Cleans up sandbox namespace
- GET /api/v1/workload/samples: Provides Broken, Fragile, and Production sample manifests
"""
from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any

from app.services.manifest_validator import ManifestValidator
from app.services.manifest_analyzer import ManifestAnalyzer
from app.services.dynamic_sandbox import DynamicSandboxManager
from app.services.persistence import store
from app.schemas.experiment import ExperimentRecord
from app.services.sandbox_metrics import teardown_sandbox_metrics

router = APIRouter()


class YamlValidateRequest(BaseModel):
    yaml_content: str


class SandboxDeployRequest(BaseModel):
    yaml_content: str
    namespace_prefix: Optional[str] = "sandbox"
    max_pods: Optional[int] = Field(10, ge=1, le=25, description="Pod quota for this sandbox (1–25)")


class SandboxTestRequest(BaseModel):
    namespace: str
    scenario_type: Optional[str] = "traffic"  # "traffic" or "pod_failure"
    traffic_multiplier: Optional[float] = 1.0
    kill_pod: Optional[bool] = False  # Backward compatibility flag
    thresholds: Optional[Dict[str, Any]] = None  # e.g. {"max_p95_latency_ms": 200, "max_error_rate_pct": 5}
    duration_seconds: Optional[int] = Field(
        30,
        ge=6,
        le=120,
        description="Traffic test duration in seconds (6–120). Longer durations allow HPA to react.",
    )


@router.post("/validate", summary="Validate Kubernetes YAML Manifest")
def validate_manifest(req: YamlValidateRequest):
    """Parses manifest, validates API versions, names, quotas, requests vs limits, targetPorts, and NodePorts."""
    res = ManifestValidator.validate(req.yaml_content)
    res["static_analysis"] = ManifestAnalyzer.analyze(req.yaml_content)
    return res


@router.post("/analyze", summary="Run Static Production Rules Analysis")
def analyze_manifest(req: YamlValidateRequest):
    """Inspects manifest against 8 production best-practice rules (severity, path, evidence, suggested)."""
    return {"findings": ManifestAnalyzer.analyze(req.yaml_content)}


@router.post("/deploy", summary="Create Isolated Sandbox and Deploy Manifest")
@router.post("/deploy-sandbox", include_in_schema=False)
def deploy_sandbox(req: SandboxDeployRequest):
    """Validates and applies user manifest into a real ephemeral namespace on Minikube."""
    val_res = ManifestValidator.validate(req.yaml_content)
    if not val_res["valid"]:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={
                "message": "Manifest validation failed",
                "error_count": val_res.get("error_count", len(val_res["errors"])),
                "errors": val_res["errors"],
            },
        )

    result = DynamicSandboxManager.deploy_to_sandbox(
        yaml_content=req.yaml_content,
        namespace_prefix=req.namespace_prefix or "sandbox",
        max_pods=req.max_pods or 10,
    )
    if not result.get("success"):
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=result.get("error", "Failed to deploy to sandbox"),
        )
    return result


@router.post("/test", summary="Run In-Cluster Load Generator or Pod Chaos Against Sandbox")
@router.post("/stress-sandbox", include_in_schema=False)
def test_sandbox(req: SandboxTestRequest):
    """Runs real in-cluster 'hey' load test or terminates pod to measure failover."""
    sc_type = "pod_failure" if req.kill_pod else (req.scenario_type or "traffic")
    multiplier = req.traffic_multiplier if req.traffic_multiplier is not None else 1.0

    res = DynamicSandboxManager.run_test_scenario(
        namespace=req.namespace,
        scenario_type=sc_type,
        traffic_multiplier=multiplier,
        thresholds=req.thresholds,
        duration_seconds=req.duration_seconds or 30,
    )
    if not res.get("success"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=res.get("error", "Test execution failed"),
        )
    return res


@router.get("/sandboxes", summary="List All Active Sandboxes")
def list_sandboxes():
    """Returns all active sandbox namespaces with age, status, pod count, CPU, and memory use."""
    return {"sandboxes": DynamicSandboxManager.list_sandboxes()}


@router.delete("/sandbox/{namespace}", summary="Delete Specific Sandbox")
def delete_sandbox_by_name(namespace: str):
    """Deletes a sandbox namespace by name. Retains experiment records."""
    teardown_sandbox_metrics(namespace)
    return DynamicSandboxManager.teardown_sandbox(namespace)


@router.delete("/teardown", summary="Clean Up Ephemeral Sandbox Namespace")
@router.delete("/teardown-sandbox", include_in_schema=False)
def teardown_sandbox(namespace: str):
    """Destroys the sandbox namespace and its pods on Minikube.
    Also removes all Prometheus metric label sets for this namespace.
    """
    # Clean up Prometheus gauges first (before the namespace is gone)
    teardown_sandbox_metrics(namespace)
    return DynamicSandboxManager.teardown_sandbox(namespace)


@router.get("/samples", summary="Get Pre-configured Sample Manifests")
def get_sample_manifests():
    """Returns Broken (8 errors), Fragile Architecture, and Production Hardened Architecture samples."""
    return {
        "broken": {
            "title": "Broken Sample (8 Schema & Lint Errors)",
            "description": "Contains deprecated API version, RFC 1123 name violation, string replicas, selector mismatch, request > limit, bad indentation, targetPort mismatch, and invalid nodePort.",
            "yaml": """apiVersion: apps/v1beta1 # Error 1: Deprecated API version (should be apps/v1)
kind: Deployment
metadata:
  name: Broken_App_Name # Error 2: Uppercase letters and underscores are invalid in DNS subdomains
  labels:
    app: web-app
spec:
  replicas: "3" # Error 3: String instead of an integer
  selector:
    matchLabels:
      app: frontend # Error 4: Mismatch with template labels below (frontend vs web-app)
  template:
    metadata:
      labels:
        app: web-app
    spec:
      containers:
      - name: nginx-container
        image: nginx:latest
        ports:
        - containerPort: 80
        resources:
          limits:
            memory: "128Mi"
            cpu: "500m"
          requests:
            memory: "256Mi" # Error 5: Request exceeds limit (256Mi > 128Mi)
            cpu: "250m"
      - name: sidecar-logger
          image: busybox # Error 6: Bad YAML indentation (over-indented under name)
          command: ["sh", "-c", "echo Hello"]

---
apiVersion: v1
kind: Service
metadata:
  name: web-service
spec:
  type: NodePort
  selector:
    app: web-app
  ports:
    - protocol: TCP
      port: 80
      targetPort: 8080 # Error 7: Container listens on port 80, not 8080
      nodePort: 80 # Error 8: NodePort must be in the 30000-32767 range
""",
        },
        "fragile": {
            "title": "Fragile Sample (Constrained Limits, Single Replica)",
            "description": "Single replica with severely constrained 14Mi memory limit, no readiness probes, and no HPA. Crashes or OOMKills under 3x traffic surges and suffers 100% outage on pod eviction.",
            "yaml": """apiVersion: apps/v1
kind: Deployment
metadata:
  name: fragile-service
  labels:
    app: fragile-service
spec:
  replicas: 1
  selector:
    matchLabels:
      app: fragile-service
  template:
    metadata:
      labels:
        app: fragile-service
    spec:
      containers:
      - name: web
        image: nginx:alpine
        ports:
        - containerPort: 80
        resources:
          limits:
            memory: "14Mi"
            cpu: "50m"
          requests:
            memory: "10Mi"
            cpu: "25m"
---
apiVersion: v1
kind: Service
metadata:
  name: fragile-service
spec:
  type: ClusterIP
  selector:
    app: fragile-service
  ports:
  - port: 80
    targetPort: 80
""",
        },
        "production": {
            "title": "Production Hardened Sample (Limits, Probes, HPA)",
            "description": "Multi-replica deployment with balanced requests/limits, readiness probe, ClusterIP service, and HorizontalPodAutoscaler.",
            "yaml": """apiVersion: apps/v1
kind: Deployment
metadata:
  name: hardened-service
  labels:
    app: hardened-service
spec:
  replicas: 2
  selector:
    matchLabels:
      app: hardened-service
  template:
    metadata:
      labels:
        app: hardened-service
    spec:
      containers:
      - name: web
        image: nginx:alpine
        ports:
        - containerPort: 80
        resources:
          limits:
            memory: "128Mi"
            cpu: "250m"
          requests:
            memory: "64Mi"
            cpu: "100m"
        readinessProbe:
          httpGet:
            path: /
            port: 80
          initialDelaySeconds: 2
          periodSeconds: 5
---
apiVersion: v1
kind: Service
metadata:
  name: hardened-service
spec:
  type: ClusterIP
  selector:
    app: hardened-service
  ports:
  - port: 80
    targetPort: 80
---
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: hardened-service-hpa
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: hardened-service
  minReplicas: 2
  maxReplicas: 4
  metrics:
  - type: Resource
    resource:
      name: cpu
      target:
        type: Utilization
        averageUtilization: 70
""",
        },
        "cpu-stress": {
            "title": "CPU-Bound App — Will fail under load without HPA",
            "description": "Single-replica Python HTTP server that does real CPU work (10k sqrt per request). Hits the 250m CPU limit quickly. Demonstrates throttling and latency degradation under 3x+ load. No HPA — will FAIL. Add HPA to see it pass.",
            "yaml": """apiVersion: apps/v1
kind: Deployment
metadata:
  name: cpu-stress-app
  labels:
    app: cpu-stress-app
spec:
  replicas: 1
  selector:
    matchLabels:
      app: cpu-stress-app
  template:
    metadata:
      labels:
        app: cpu-stress-app
    spec:
      containers:
      - name: web
        image: python:3.11-alpine
        ports:
        - containerPort: 8080
        command:
          - python3
          - "-c"
          - |
            import http.server, math, socketserver
            class H(http.server.BaseHTTPRequestHandler):
              def do_GET(self):
                x = sum(math.sqrt(i) for i in range(10000))
                body = f'result={x:.2f}'.encode()
                self.send_response(200)
                self.send_header('Content-Length', len(body))
                self.end_headers()
                self.wfile.write(body)
              def log_message(self, *a): pass
            socketserver.TCPServer(('', 8080), H).serve_forever()
        resources:
          requests:
            memory: "64Mi"
            cpu: "100m"
          limits:
            memory: "128Mi"
            cpu: "250m"
        readinessProbe:
          httpGet:
            path: /
            port: 8080
          initialDelaySeconds: 5
          periodSeconds: 5
          failureThreshold: 3
---
apiVersion: v1
kind: Service
metadata:
  name: cpu-stress-app-service
spec:
  type: ClusterIP
  selector:
    app: cpu-stress-app
  ports:
  - port: 80
    targetPort: 8080
""",
        },
    }


@router.get("/experiments", response_model=List[ExperimentRecord], summary="List Sandbox Experiment History")
def list_sandbox_experiments():
    """Returns all experiment records written by DynamicSandboxManager during sandbox test runs."""
    return store.list_experiments()
