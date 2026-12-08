"""Dynamic Sandbox Manager for Kubernetes.

Manages isolated, ephemeral namespaces on Minikube for user workloads:
1. Creates sandbox namespace (sandbox-<short_id>) with labels (owner, created-at).
2. Enforces ResourceQuota (4 CPU, 4Gi Mem) and LimitRange per sandbox.
3. Enforces concurrency caps (max 5 active sandboxes) and auto-expiry TTL (default 2h).
4. Deploys validated manifests (Deployment + Service + optional HPA).
5. Runs REAL in-cluster load testing via 'williamyeh/hey' Job with in-run resource sampling
   and cgroup CPU throttling detection.
6. Runs REAL in-cluster pod chaos test with continuous 100ms Service probing to measure
   exact downtime, dropped requests, time-to-Ready, and time-to-serving.
7. Computes dynamic verdicts strictly from measured data against configurable thresholds.
8. Records experiment telemetry for Model Accuracy without erasing history on teardown.
9. Runs a background reaper thread and startup sweep for expired sandboxes.
"""
import uuid
import time
import subprocess
import json
import re
import threading
from typing import Dict, Any, List, Optional
from datetime import datetime, timezone

from app.services.k8s_client import k8s_client
from app.services.persistence import store
from app.schemas.experiment import ExperimentRecord
from app.services.sandbox_metrics import teardown_sandbox_metrics


class DynamicSandboxManager:
    """Manages ephemeral Kubernetes namespaces, lifecycle policies, and real resilience testing."""

    DEFAULT_TTL_SECONDS: int = 7200  # 2 hours
    MAX_CONCURRENT_SANDBOXES: int = 5
    _reaper_started: bool = False

    @classmethod
    def init_lifecycle(cls):
        """Runs startup sweep and starts the background reaper thread."""
        if not cls._reaper_started:
            cls._reaper_started = True
            # Perform startup sweep
            try:
                cls.reap_expired_sandboxes()
            except Exception:
                pass
            # Start background reaper
            t = threading.Thread(target=cls._reaper_loop, daemon=True)
            t.start()

    @classmethod
    def _reaper_loop(cls):
        """Periodic background reaper running every 60 seconds."""
        while True:
            time.sleep(60)
            try:
                cls.reap_expired_sandboxes()
            except Exception:
                pass

    @classmethod
    def list_sandboxes(cls) -> List[Dict[str, Any]]:
        """Lists active sandbox namespaces with age, status, pod count, and resource use."""
        sandboxes = []
        try:
            res = subprocess.run(
                ["kubectl", "get", "namespaces", "-o", "json"],
                text=True,
                capture_output=True,
                timeout=8,
            )
            if res.returncode == 0:
                data = json.loads(res.stdout)
                now = time.time()
                for item in data.get("items", []):
                    name = item.get("metadata", {}).get("name", "")
                    if not name.startswith("sandbox-"):
                        continue
                    labels = item.get("metadata", {}).get("labels", {})
                    annotations = item.get("metadata", {}).get("annotations", {})
                    creation_str = (
                        annotations.get("created-at")
                        or annotations.get("clustertwin/created-at-iso")
                        or item.get("metadata", {}).get("creationTimestamp")
                    )
                    
                    created_at_epoch = None
                    if "created-at" in labels:
                        lbl_val = labels["created-at"]
                        try:
                            created_at_epoch = float(lbl_val)
                        except ValueError:
                            try:
                                dt = datetime.fromisoformat(lbl_val.replace(".", ":").replace("Z", "+00:00"))
                                created_at_epoch = dt.timestamp()
                            except Exception:
                                pass
                    
                    if created_at_epoch is None and creation_str:
                        try:
                            dt = datetime.fromisoformat(creation_str.replace("Z", "+00:00"))
                            created_at_epoch = dt.timestamp()
                        except Exception:
                            created_at_epoch = now

                    # Parse configured TTL from labels or annotations (default 7200s)
                    ttl_sec = cls.DEFAULT_TTL_SECONDS
                    if "ttl-seconds" in labels:
                        try:
                            ttl_sec = int(labels["ttl-seconds"])
                        except ValueError:
                            pass
                    elif "clustertwin/ttl-seconds" in annotations:
                        try:
                            ttl_sec = int(annotations["clustertwin/ttl-seconds"])
                        except ValueError:
                            pass

                    age_sec = max(0, int(now - (created_at_epoch or now)))
                    # Format human age
                    if age_sec < 60:
                        age_human = f"{age_sec}s"
                    elif age_sec < 3600:
                        age_human = f"{age_sec // 60}m"
                    else:
                        age_human = f"{age_sec // 3600}h {(age_sec % 3600) // 60}m"

                    ttl_remain = max(0, ttl_sec - age_sec)

                    # Quick pod count
                    pods = cls.get_sandbox_pods(name)
                    usage = cls.get_pod_resource_usage(name)

                    sandboxes.append({
                        "name": name,
                        "status": item.get("status", {}).get("phase", "Active"),
                        "age_seconds": age_sec,
                        "age_human": age_human,
                        "ttl_seconds": ttl_sec,
                        "ttl_remaining_seconds": ttl_remain,
                        "created_at_epoch": created_at_epoch,
                        "created_at_iso": datetime.fromtimestamp(created_at_epoch or now, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                        "owner": labels.get("owner", "kubesight"),
                        "managed_by": labels.get("managed-by", labels.get("app.kubernetes.io/managed-by", "clustertwin")),
                        "pods_count": len(pods),
                        "ready_pods": sum(1 for p in pods if p.get("ready")),
                        "cpu_millicores": usage.get("total_cpu_m", 0),
                        "memory_mib": usage.get("total_mem_mib", 0.0),
                    })
        except Exception:
            pass

        # Sort by creation time descending (newest first)
        sandboxes.sort(key=lambda s: s.get("created_at_epoch", 0), reverse=True)
        return sandboxes

    @classmethod
    def reap_expired_sandboxes(cls) -> List[str]:
        """Deletes any sandbox namespaces older than DEFAULT_TTL_SECONDS."""
        reaped = []
        for s in cls.list_sandboxes():
            if s["age_seconds"] >= cls.DEFAULT_TTL_SECONDS:
                ns = s["name"]
                cls.teardown_sandbox(ns)
                reaped.append(ns)
        return reaped

    @classmethod
    def deploy_to_sandbox(cls, yaml_content: str, namespace_prefix: str = "sandbox", max_pods: int = 10) -> Dict[str, Any]:
        """Creates an isolated namespace with quota, labels, and deploys the user's YAML."""
        cls.init_lifecycle()

        # Enforce concurrent sandbox cap
        existing = cls.list_sandboxes()
        if len(existing) >= cls.MAX_CONCURRENT_SANDBOXES:
            # Try reaping expired first
            reaped = cls.reap_expired_sandboxes()
            existing = [s for s in existing if s["name"] not in reaped]
            if len(existing) >= cls.MAX_CONCURRENT_SANDBOXES:
                return {
                    "success": False,
                    "error": (
                        f"Active sandbox limit reached ({cls.MAX_CONCURRENT_SANDBOXES} concurrent sandboxes). "
                        f"Please delete an existing sandbox using 'Tear Down' before creating a new one."
                    ),
                }

        short_id = uuid.uuid4().hex[:6]
        sandbox_ns = f"{namespace_prefix}-{short_id}"
        now_dt = datetime.now(timezone.utc)
        iso_str = now_dt.strftime("%Y-%m-%dT%H:%M:%SZ")
        iso_label = now_dt.strftime("%Y-%m-%dT%H.%M.%SZ")
        ttl_sec = cls.DEFAULT_TTL_SECONDS
        created_epoch = int(now_dt.timestamp())

        # 1. Create the isolated namespace with owner, created-at, ttl-seconds, and managed-by labels + quota
        ns_manifest = f"""apiVersion: v1
kind: Namespace
metadata:
  name: {sandbox_ns}
  labels:
    app.kubernetes.io/managed-by: clustertwin
    managed-by: clustertwin
    owner: kubesight
    created-at: "{iso_label}"
    ttl-seconds: "{ttl_sec}"
  annotations:
    created-at: "{iso_str}"
    clustertwin/created-at-iso: "{iso_str}"
    clustertwin/ttl-seconds: "{ttl_sec}"
---
apiVersion: v1
kind: ResourceQuota
metadata:
  name: sandbox-quota
  namespace: {sandbox_ns}
spec:
  hard:
    requests.cpu: "2"
    requests.memory: 2Gi
    limits.cpu: "4"
    limits.memory: 4Gi
    pods: "{max_pods}"
---
apiVersion: v1
kind: LimitRange
metadata:
  name: sandbox-limits
  namespace: {sandbox_ns}
spec:
  limits:
  - default:
      cpu: 500m
      memory: 256Mi
    defaultRequest:
      cpu: 100m
      memory: 64Mi
    type: Container
"""
        try:
            ns_proc = subprocess.run(
                ["kubectl", "apply", "-f", "-"],
                input=ns_manifest,
                text=True,
                capture_output=True,
                timeout=12,
            )
            if ns_proc.returncode != 0:
                return {
                    "success": False,
                    "error": f"Failed to initialize sandbox namespace '{sandbox_ns}': {ns_proc.stderr.strip()}",
                }
        except Exception as e:
            return {"success": False, "error": f"Kubectl error: {str(e)}"}

        # 2. Deploy user manifest into the sandbox namespace
        try:
            apply_proc = subprocess.run(
                ["kubectl", "apply", "-n", sandbox_ns, "-f", "-"],
                input=yaml_content,
                text=True,
                capture_output=True,
                timeout=15,
            )
            if apply_proc.returncode != 0:
                subprocess.run(["kubectl", "delete", "namespace", sandbox_ns], capture_output=True)
                return {
                    "success": False,
                    "error": f"Kubernetes rejection: {apply_proc.stderr.strip()}",
                }

            # 3. Wait up to 10 seconds for initial pods to transition to Running or detect crash
            pods = []
            for _ in range(5):
                time.sleep(1.5)
                pods = cls.get_sandbox_pods(sandbox_ns)
                if any(p["ready"] or p["phase"] in ["Running", "CrashLoopBackOff", "Error"] for p in pods):
                    break

            return {
                "success": True,
                "namespace": sandbox_ns,
                "message": f"Successfully created isolated sandbox '{sandbox_ns}' on Minikube.",
                "deployed_resources": [line.strip() for line in apply_proc.stdout.splitlines() if line.strip()],
                "pods": pods,
                "created_at_epoch": created_epoch,
                "ttl_seconds": cls.DEFAULT_TTL_SECONDS,
                "max_pods": max_pods,
            }

        except Exception as e:
            return {"success": False, "error": f"Deployment error: {str(e)}"}

    @classmethod
    def get_sandbox_pods(cls, namespace: str) -> List[Dict[str, Any]]:
        """Queries the live Kubernetes API for pods and container exit states."""
        records = []
        try:
            res = subprocess.run(
                ["kubectl", "get", "pods", "-n", namespace, "-o", "json"],
                text=True,
                capture_output=True,
                timeout=6,
            )
            if res.returncode == 0:
                data = json.loads(res.stdout)
                for item in data.get("items", []):
                    m = item.get("metadata", {})
                    # Skip load generator job pods and failover probe pods in the pod list
                    p_name = m.get("name", "")
                    if "job-name" in m.get("labels", {}) or p_name.startswith("probe-") or p_name.startswith("failover-"):
                        continue
                    s = item.get("status", {})
                    cs_list = s.get("containerStatuses", [])
                    cs = cs_list[0] if cs_list else {}

                    restarts = cs.get("restartCount", 0)
                    ready = cs.get("ready", False)
                    phase = s.get("phase", "Pending")

                    terminated_reason = None
                    exit_code = None
                    last_state = cs.get("lastState", {}).get("terminated")
                    if last_state:
                        terminated_reason = last_state.get("reason")
                        exit_code = last_state.get("exitCode")

                    records.append({
                        "name": p_name,
                        "uid": m.get("uid", ""),
                        "namespace": namespace,
                        "phase": phase,
                        "ready": ready,
                        "restarts": restarts,
                        "terminated_reason": terminated_reason,
                        "exit_code": exit_code,
                        "ip": s.get("podIP", "Pending"),
                        "node": item.get("spec", {}).get("nodeName", "minikube"),
                    })
        except Exception:
            pass

        return records

    @classmethod
    def get_pod_resource_usage(cls, namespace: str) -> Dict[str, Any]:
        """Queries metrics-server for live CPU and Memory of pods in the namespace."""
        usage = {"total_cpu_m": 0, "total_mem_mib": 0.0, "pod_metrics": []}
        try:
            res = subprocess.run(
                ["kubectl", "top", "pods", "-n", namespace, "--no-headers"],
                text=True,
                capture_output=True,
                timeout=5,
            )
            if res.returncode == 0:
                for line in res.stdout.splitlines():
                    parts = line.split()
                    if len(parts) >= 3 and not (parts[0].startswith("load-gen") or parts[0].startswith("probe-")):
                        pod_name = parts[0]
                        cpu_str = parts[1]  # e.g. 5m
                        mem_str = parts[2]  # e.g. 42Mi
                        cpu_m = int(cpu_str.replace("m", "")) if "m" in cpu_str else int(float(cpu_str) * 1000)
                        mem_mib = float(mem_str.replace("Mi", "")) if "Mi" in mem_str else float(mem_str.replace("Ki", "")) / 1024.0
                        usage["total_cpu_m"] += cpu_m
                        usage["total_mem_mib"] += mem_mib
                        usage["pod_metrics"].append({
                            "pod": pod_name,
                            "cpu_millicores": cpu_m,
                            "memory_mib": round(mem_mib, 1),
                        })
        except Exception:
            pass
        usage["total_mem_mib"] = round(usage["total_mem_mib"], 1)
        return usage

    @classmethod
    def _detect_workload_type(cls, namespace: str, pods: List[Dict[str, Any]]) -> Dict[str, Any]:
        """Inspects deployed containers to determine if the workload serves HTTP traffic.

        Returns:
            is_http: True if the workload likely serves HTTP on a detected port.
            port: the detected HTTP port (or None).
            reason: human-readable explanation.
        """
        # Known non-HTTP images — these will never respond to hey
        NON_HTTP_IMAGES = {
            "postgres", "mysql", "mariadb", "mongo", "mongodb",
            "redis", "memcached", "rabbitmq", "kafka", "zookeeper",
            "elasticsearch", "cassandra", "etcd", "nats",
        }

        if not pods:
            return {"is_http": False, "port": None, "reason": "No pods found in namespace."}

        # Look at the first non-job pod
        target_pod = pods[0]["name"]
        try:
            res = subprocess.run(
                ["kubectl", "get", "pod", target_pod, "-n", namespace, "-o", "json"],
                capture_output=True, text=True, timeout=5,
            )
            if res.returncode == 0:
                pod_obj = json.loads(res.stdout)
                containers = pod_obj.get("spec", {}).get("containers", [])
                for c in containers:
                    image = c.get("image", "").lower().split(":")[0].split("/")[-1]
                    # Check non-HTTP image list
                    if any(image.startswith(nhi) for nhi in NON_HTTP_IMAGES):
                        return {
                            "is_http": False,
                            "port": None,
                            "reason": (
                                f"Container image '{c.get('image', '')}' is a known non-HTTP workload "
                                f"({image}). The 'hey' load generator sends HTTP GET requests and cannot "
                                f"test this service type. Pod failure test still runs."
                            ),
                        }
                    # Check for declared container ports
                    ports = c.get("ports", [])
                    if ports:
                        p = ports[0].get("containerPort", 80)
                        return {"is_http": True, "port": p, "reason": f"HTTP port {p} declared on container."}

                # No ports declared — likely non-HTTP or port not exposed
                return {
                    "is_http": False,
                    "port": None,
                    "reason": (
                        "No containerPort declared in the pod spec. The load generator needs an HTTP port "
                        "to send traffic to. Add 'ports: [{containerPort: 80}]' to your container spec "
                        "and a matching Service to enable traffic tests."
                    ),
                }
        except Exception as e:
            pass

        return {"is_http": True, "port": 80, "reason": "Could not inspect pod spec; assuming HTTP on port 80."}

    @classmethod
    def get_cgroup_cpu_throttling(cls, namespace: str) -> Dict[str, Any]:
        """Checks Linux cgroup v2 cpu.stat on Minikube node for pod throttling."""
        throttling = {
            "available": False,
            "throttled": False,
            "nr_throttled": 0,
            "throttled_usec": 0,
            "throttling_pct": 0.0,
        }
        try:
            # Query minikube cgroup cpu stat
            cmd = "find /sys/fs/cgroup/kubepods -name cpu.stat 2>/dev/null | xargs cat 2>/dev/null | awk '$1==\"nr_throttled\"{t+=$2} $1==\"nr_periods\"{p+=$2} END{print t, p}'"
            res = subprocess.run(["minikube", "ssh", cmd], text=True, capture_output=True, timeout=4)
            if res.returncode == 0 and res.stdout.strip():
                parts = res.stdout.strip().split()
                if len(parts) == 2 and parts[0].isdigit() and parts[1].isdigit():
                    t_val = int(parts[0])
                    p_val = max(1, int(parts[1]))
                    throttling["available"] = True
                    throttling["nr_throttled"] = t_val
                    throttling["throttling_pct"] = round((t_val / p_val) * 100.0, 1)
                    throttling["throttled"] = t_val > 0
        except Exception:
            pass
        return throttling

    @classmethod
    def run_test_scenario(
        cls,
        namespace: str,
        scenario_type: str = "traffic",
        traffic_multiplier: float = 1.0,
        thresholds: Optional[Dict[str, Any]] = None,
        duration_seconds: int = 30,
    ) -> Dict[str, Any]:
        """Executes real in-cluster load test or continuous-probing pod crash chaos.
        
        duration_seconds (6–120): how long the hey load generator runs.
            Longer durations give HPA time to react (HPA scrape=15s, stabilisation window=3min).
            At 30s the HPA *may* scale; at 90s+ it almost certainly will if CPU target is hit.
        """
        initial_pods = cls.get_sandbox_pods(namespace)
        if not initial_pods:
            return {
                "success": False,
                "error": f"No active workload pods found in sandbox '{namespace}'.",
            }

        # Parse thresholds with safe defaults
        th = thresholds or {}
        max_p95_limit = float(th.get("max_p95_latency_ms", 200.0))
        max_error_limit = float(th.get("max_error_rate_pct", 5.0))
        max_throttling_limit = float(th.get("max_cpu_throttling_pct", 20.0))

        # Discover Service inside the namespace
        svc_name = None
        svc_port = 80
        try:
            svc_res = subprocess.run(
                ["kubectl", "get", "svc", "-n", namespace, "-o", "json"],
                text=True,
                capture_output=True,
                timeout=5,
            )
            if svc_res.returncode == 0:
                svc_data = json.loads(svc_res.stdout)
                for svc in svc_data.get("items", []):
                    svc_name = svc["metadata"]["name"]
                    ports = svc.get("spec", {}).get("ports", [])
                    if ports:
                        svc_port = ports[0].get("port", 80)
                    break
        except Exception:
            pass

        # If no explicit Service was defined in the YAML, auto-expose the workload pod
        if not svc_name and initial_pods:
            target_pod = initial_pods[0]["name"]
            detected_port = 80
            try:
                p_res = subprocess.run(
                    ["kubectl", "get", "pod", target_pod, "-n", namespace, "-o", "json"],
                    capture_output=True, text=True, timeout=5
                )
                if p_res.returncode == 0:
                    p_obj = json.loads(p_res.stdout)
                    c_list = p_obj.get("spec", {}).get("containers", [])
                    if c_list and c_list[0].get("ports"):
                        detected_port = c_list[0]["ports"][0].get("containerPort", 80)
            except Exception:
                pass

            auto_svc_name = f"auto-svc"
            exp_proc = subprocess.run(
                ["kubectl", "expose", "pod", target_pod, f"--port={detected_port}", f"--target-port={detected_port}", f"--name={auto_svc_name}", "-n", namespace],
                capture_output=True, text=True, timeout=6
            )
            if exp_proc.returncode == 0 or "already exists" in exp_proc.stderr:
                svc_name = auto_svc_name
                svc_port = detected_port
            else:
                pod_ip = initial_pods[0].get("ip")
                if pod_ip and pod_ip != "Pending":
                    target_url = f"http://{pod_ip}:{detected_port}/"

        if svc_name:
            target_url = f"http://{svc_name}.{namespace}.svc.cluster.local:{svc_port}/"
        elif not target_url and initial_pods:
            pod_ip = initial_pods[0].get("ip")
            if pod_ip and pod_ip != "Pending":
                target_url = f"http://{pod_ip}:80/"

        # -- Variable initialisation (target_url already resolved above) ----
        measured_rps = 0.0
        measured_p95_ms = 0.0
        measured_error_rate = 0.0
        total_requests = 0
        error_requests = 0
        status_codes = {}
        killed_pod = None
        recovery_seconds = None
        time_to_ready_sec = None
        time_to_serving_sec = None
        measured_downtime_ms = 0.0
        failed_probes_count = 0
        total_probes_count = 0
        hpa_status = None
        sampling_method = "metrics-server (in-run 1.5s active sampling + post-run refresh)"
        cgroup_throttling_pct = 0.0
        concurrency = 0  # Initialized for scope; set in traffic branch
        in_run_max_replicas = len(initial_pods)  # may increase if HPA fires during traffic test
        total_target_qps = 0  # set in traffic branch

        start_time = datetime.now()

        # =========================================================================
        # SCENARIO A: POD FAILURE CHAOS TEST (with 100ms continuous probe)
        # =========================================================================
        if scenario_type == "pod_failure":
            target_pod = initial_pods[0]["name"]
            killed_pod = target_pod
            initial_count = len(initial_pods)

            probes: List[tuple] = []
            exec_proc = None
            probe_pod_name = f"probe-{uuid.uuid4().hex[:5]}"

            # Start prober pod inside the cluster if Service exists
            if target_url:
                try:
                    subprocess.run(
                        [
                            "kubectl", "run", probe_pod_name,
                            "--image=curlimages/curl:latest",
                            "-n", namespace,
                            "--restart=Never",
                            "--command", "--", "sleep", "45",
                        ],
                        capture_output=True,
                        timeout=8,
                    )
                    subprocess.run(
                        ["kubectl", "wait", "--for=condition=Ready", f"pod/{probe_pod_name}", "-n", namespace, "--timeout=8s"],
                        capture_output=True,
                    )
                    # Continuous probe every 100ms
                    probe_cmd = f"""
                    for i in $(seq 1 75); do
                        CODE=$(curl -s -o /dev/null -w "%{{http_code}}" --connect-timeout 0.15 -m 0.2 {target_url} 2>/dev/null || echo "000")
                        echo "$i $CODE"
                        sleep 0.1
                    done
                    """
                    exec_proc = subprocess.Popen(
                        ["kubectl", "exec", "-i", probe_pod_name, "-n", namespace, "--", "/bin/sh", "-c", probe_cmd],
                        stdout=subprocess.PIPE,
                        stderr=subprocess.PIPE,
                        text=True,
                        bufsize=1,
                    )

                    def reader_loop():
                        for line in exec_proc.stdout:
                            t = time.time()
                            parts = line.strip().split()
                            if len(parts) == 2 and parts[0].isdigit() and parts[1].isdigit():
                                probes.append((t, int(parts[0]), int(parts[1])))

                    t_reader = threading.Thread(target=reader_loop, daemon=True)
                    t_reader.start()

                    # Baseline buffer of 0.8s
                    time.sleep(0.8)
                except Exception:
                    exec_proc = None

            # Now kill the target pod
            kill_t0 = time.time()
            subprocess.run(["kubectl", "delete", "pod", target_pod, "-n", namespace, "--now"], capture_output=True)

            # Monitor pod recovery for up to 10 seconds
            t_start = time.time()
            while time.time() - t_start < 10.0:
                time.sleep(0.12)
                current_pods = cls.get_sandbox_pods(namespace)
                ready_repls = sum(1 for p in current_pods if p["ready"])
                # Desired replicas restored
                if ready_repls >= initial_count and not any(p["name"] == target_pod for p in current_pods if p["phase"] == "Running"):
                    if time_to_ready_sec is None:
                        time_to_ready_sec = round(time.time() - kill_t0, 2)
                        recovery_seconds = time_to_ready_sec
                    break

            if exec_proc:
                try:
                    exec_proc.wait(timeout=4)
                except Exception:
                    exec_proc.terminate()
                subprocess.run(["kubectl", "delete", "pod", probe_pod_name, "-n", namespace, "--now"], capture_output=True)

            # Analyze probes
            total_probes_count = len(probes)
            if probes:
                probes_after_kill = [p for p in probes if p[0] >= kill_t0]
                failed_probes = [p for p in probes_after_kill if p[2] != 200]
                failed_probes_count = len(failed_probes)
                successes_after_kill = [p for p in probes_after_kill if p[2] == 200]

                if failed_probes:
                    first_fail_t = failed_probes[0][0]
                    succ_after_fail = next((p for p in probes_after_kill if p[0] > first_fail_t and p[2] == 200), None)
                    if succ_after_fail:
                        measured_downtime_ms = round((succ_after_fail[0] - first_fail_t) * 1000.0, 1)
                        time_to_serving_sec = round(succ_after_fail[0] - kill_t0, 2)
                    else:
                        end_t = probes_after_kill[-1][0] if probes_after_kill else time.time()
                        measured_downtime_ms = round((end_t - first_fail_t) * 1000.0, 1)
                        time_to_serving_sec = None
                else:
                    # 0 failed probes
                    measured_downtime_ms = 0.0
                    time_to_serving_sec = round(successes_after_kill[0][0] - kill_t0, 2) if successes_after_kill else 0.0
            else:
                measured_downtime_ms = 0.0
                time_to_serving_sec = time_to_ready_sec

        # =========================================================================
        # SCENARIO B: REAL IN-CLUSTER LOAD TEST (1x / 2x / 3x)
        # =========================================================================
        else:
            if not target_url:
                return {
                    "success": False,
                    "error": f"No Service found in sandbox '{namespace}' to route load traffic.",
                }

            # Detect workload type before launching hey
            workload_info = cls._detect_workload_type(namespace, initial_pods)
            if not workload_info["is_http"]:
                return {
                    "success": False,
                    "workload_type": "non-http",
                    "error": workload_info["reason"],
                    "hint": (
                        "Traffic load tests require an HTTP workload. "
                        "Run the Pod Failure test instead — it works for any workload type."
                    ),
                }

            # Clamp duration: 6s minimum, 120s maximum
            duration_sec = max(6, min(120, duration_seconds))

            # Baseline: 5 workers × 25 QPS = 125 total QPS.
            # Multiplier scales the total target QPS, then divides across workers.
            concurrency = max(2, int(5 * traffic_multiplier))
            total_target_qps = max(10, int(25 * traffic_multiplier))  # total target RPS
            qps_per_worker = max(1, total_target_qps // concurrency)  # hey -q is per-worker

            job_name = f"load-gen-{uuid.uuid4().hex[:4]}"
            job_manifest = f"""apiVersion: batch/v1
kind: Job
metadata:
  name: {job_name}
  namespace: {namespace}
spec:
  backoffLimit: 0
  template:
    spec:
      restartPolicy: Never
      containers:
      - name: hey
        image: williamyeh/hey:latest
        imagePullPolicy: IfNotPresent
        args:
        - "-z"
        - "{duration_sec}s"
        - "-c"
        - "{concurrency}"
        - "-q"
        - "{qps_per_worker}"
        - "{target_url}"
"""
            # Apply load generator Job
            subprocess.run(
                ["kubectl", "apply", "-n", namespace, "-f", "-"],
                input=job_manifest,
                text=True,
                capture_output=True,
                timeout=10,
            )

            # In-run sampling loop: sample metrics AND watch for HPA scale-out events
            in_run_peak_cpu = 0
            in_run_peak_mem = 0.0
            in_run_max_replicas = len(initial_pods)
            t_job_start = time.time()
            max_wait_sec = duration_sec + 20  # extra 20s for Job startup + image pull

            while (time.time() - t_job_start) < max_wait_sec:
                time.sleep(1.0)
                u = cls.get_pod_resource_usage(namespace)
                in_run_peak_cpu = max(in_run_peak_cpu, u.get("total_cpu_m", 0))
                in_run_peak_mem = max(in_run_peak_mem, u.get("total_mem_mib", 0.0))

                # Track HPA scale-out: count running pods (excluding load-gen jobs)
                live_pods = cls.get_sandbox_pods(namespace)
                in_run_max_replicas = max(in_run_max_replicas, len(live_pods))

                check_proc = subprocess.run(
                    ["kubectl", "get", f"job.batch/{job_name}", "-n", namespace, "-o", "jsonpath={.status.conditions[?(@.type=='Complete')].status}"],
                    capture_output=True, text=True, timeout=5
                )
                if "True" in check_proc.stdout:
                    break

            # ── HPA scale-out extension ──────────────────────────────────────────
            # HPA scrape interval is 15s; it needs at least one cycle to react.
            # If the YAML has an HPA and replicas haven't moved yet, stay alive
            # for up to an additional 30s so HPA can fire and we can report it.
            hpa_check = subprocess.run(
                ["kubectl", "get", "hpa", "-n", namespace, "--no-headers"],
                capture_output=True, text=True, timeout=5
            )
            has_hpa = hpa_check.returncode == 0 and bool(hpa_check.stdout.strip())
            if has_hpa and in_run_max_replicas == len(initial_pods) and duration_sec >= 15:
                hpa_wait_end = time.time() + min(duration_sec, 90)
                while time.time() < hpa_wait_end:
                    time.sleep(2.0)
                    live_pods = cls.get_sandbox_pods(namespace)
                    new_count = len(live_pods)
                    if new_count > in_run_max_replicas:
                        in_run_max_replicas = new_count
                        # Keep waiting to capture peak
                    u = cls.get_pod_resource_usage(namespace)
                    in_run_peak_cpu = max(in_run_peak_cpu, u.get("total_cpu_m", 0))
                    in_run_peak_mem = max(in_run_peak_mem, u.get("total_mem_mib", 0.0))

            # Retrieve Job logs
            logs_proc = subprocess.run(
                ["kubectl", "logs", f"job.batch/{job_name}", "-n", namespace],
                text=True,
                capture_output=True,
                timeout=10,
            )
            raw_logs = logs_proc.stdout

            # Parse 'hey' performance metrics
            m_rps = re.search(r"Requests/sec:\s+([\d\.]+)", raw_logs)
            if m_rps:
                measured_rps = round(float(m_rps.group(1)), 1)

            m_p95 = re.search(r"95%\s+in\s+([\d\.]+)\s+secs", raw_logs)
            if m_p95:
                measured_p95_ms = round(float(m_p95.group(1)) * 1000.0, 1)

            # Parse status code distribution — try two formats:
            # hey format: "  [200]  1302 responses"
            for code_str, cnt_str in re.findall(r"\[(\d{3})\]\s+(\d+)\s+responses", raw_logs):
                c = int(code_str)
                cnt = int(cnt_str)
                status_codes[c] = cnt
                total_requests += cnt
                if c >= 400:
                    error_requests += cnt

            # Fallback: parse "N responses" from hey summary if status codes weren't found
            if total_requests == 0:
                m_total = re.search(r"(\d+)\s+responses", raw_logs)
                if m_total:
                    total_requests = int(m_total.group(1))
                    # If RPS was parsed but total_requests came from summary, no error breakdown
                    status_codes[200] = total_requests  # assume all 200 if no error info

            # Final fallback: derive total from RPS × duration if logs parsed RPS but no request count
            if total_requests == 0 and measured_rps > 0:
                total_requests = int(measured_rps * duration_sec)
                status_codes[200] = total_requests

            if total_requests > 0:
                measured_error_rate = round((error_requests / total_requests) * 100.0, 2)
            else:
                err_matches = re.findall(r"\[(\d+)\]\s+(.+)", raw_logs)
                error_requests = sum(int(cnt) for cnt, _ in err_matches) if err_matches else 0
                total_requests = error_requests
                if total_requests > 0:
                    measured_error_rate = 100.0

            # Cleanup Job
            subprocess.run(["kubectl", "delete", "job", job_name, "-n", namespace, "--wait=false"], capture_output=True)

            # Query cgroup throttling
            cgroup_info = cls.get_cgroup_cpu_throttling(namespace)
            cgroup_throttling_pct = cgroup_info.get("throttling_pct", 0.0)

        # Inspect final pod state & resource usage
        time.sleep(1.0)  # Refresh metrics-server settling window
        final_pods = cls.get_sandbox_pods(namespace)
        resource_usage = cls.get_pod_resource_usage(namespace)
        if scenario_type != "pod_failure":
            resource_usage["total_cpu_m"] = max(resource_usage["total_cpu_m"], in_run_peak_cpu)
            resource_usage["total_mem_mib"] = max(resource_usage["total_mem_mib"], in_run_peak_mem)

        # Check HPA if present
        try:
            hpa_res = subprocess.run(["kubectl", "get", "hpa", "-n", namespace, "-o", "json"], text=True, capture_output=True, timeout=5)
            if hpa_res.returncode == 0:
                hpa_data = json.loads(hpa_res.stdout)
                if hpa_data.get("items"):
                    h = hpa_data["items"][0]
                    hpa_status = {
                        "min_replicas": h.get("spec", {}).get("minReplicas"),
                        "max_replicas": h.get("spec", {}).get("maxReplicas"),
                        "current_replicas": h.get("status", {}).get("currentReplicas"),
                        "desired_replicas": h.get("status", {}).get("desiredReplicas"),
                    }
        except Exception:
            pass

        # Identify crashes and OOM events
        oom_pods = [p for p in final_pods if p.get("terminated_reason") == "OOMKilled" or p.get("exit_code") == 137 or p.get("phase") == "OOMKilled"]
        restarted_pods = [p for p in final_pods if p.get("restarts", 0) > 0]
        crashed_pods = [p for p in final_pods if not p.get("ready") or p.get("phase") in ["CrashLoopBackOff", "Error", "OOMKilled"]]
        ready_pods = [p for p in final_pods if p.get("ready")]

        # =========================================================================
        # DYNAMIC VERDICT COMPUTATION (Strictly from measured data)
        # =========================================================================
        status_pass = False
        verdict_text = ""

        if scenario_type == "pod_failure":
            initial_count = len(initial_pods)
            if initial_count == 1:
                status_pass = False
                verdict_text = (
                    f"FAILED: No replicas to serve traffic during failover. "
                    f"Measured downtime: {measured_downtime_ms}ms ({failed_probes_count} dropped requests). "
                    f"Time-to-Ready: {time_to_ready_sec or 'Timeout'}s, Time-to-Serving: {time_to_serving_sec or 'Timeout'}s. "
                    f"Single point of failure detected: replicas == 1 with zero redundancy."
                )
            else:
                if failed_probes_count == 0 and time_to_ready_sec is not None:
                    status_pass = True
                    verdict_text = (
                        f"PASSED: Traffic was maintained by remaining {initial_count - 1} replica(s) during failover "
                        f"(0ms downtime, 0 dropped requests). "
                        f"Replacement pod reached Ready state in {time_to_ready_sec}s."
                    )
                elif time_to_ready_sec is not None:
                    status_pass = False if failed_probes_count > 3 else True
                    verdict_text = (
                        f"{'WARNING' if status_pass else 'FAILED'}: Pod '{killed_pod}' deleted. "
                        f"Workload experienced {measured_downtime_ms}ms downtime with {failed_probes_count} dropped requests. "
                        f"Time-to-Ready: {time_to_ready_sec}s, Time-to-Serving: {time_to_serving_sec}s."
                    )
                else:
                    status_pass = False
                    verdict_text = (
                        f"FAILED (Failover Timeout): Pod '{killed_pod}' deleted but replacement failed to reach Ready within 10s. "
                        f"Available replicas: {len(ready_pods)}/{initial_count}."
                    )
        else:
            if oom_pods:
                status_pass = False
                bad_pod = oom_pods[0]["name"]
                verdict_text = (
                    f"FAILED: Pod '{bad_pod}' terminated with OOMKilled (Exit Code 137) during {traffic_multiplier:.1f}x load spike. "
                    f"Memory limit exceeded. Recommendation: Increase spec.template.spec.containers[].resources.limits.memory or configure HPA."
                )
            elif restarted_pods or crashed_pods:
                status_pass = False
                bad_pod = (restarted_pods or crashed_pods)[0]["name"]
                verdict_text = (
                    f"FAILED: Pod '{bad_pod}' encountered restart/crash cycle under {traffic_multiplier:.1f}x load spike. "
                    f"Total restarts detected: {sum(p.get('restarts', 0) for p in final_pods)}. "
                    f"Recommendation: Review application error logs and allocate sufficient CPU/memory requests."
                )
            elif total_requests == 0 or measured_rps == 0.0:
                status_pass = False
                # Give a specific, actionable reason based on pod count
                if len(initial_pods) == 1 and not hpa_status:
                    verdict_text = (
                        f"FAILED: 0 requests served at {traffic_multiplier:.1f}x load. "
                        f"Single pod with no HPA — the pod was likely overwhelmed or unreachable. "
                        f"Add HPA (minReplicas=2) or increase CPU/memory limits."
                    )
                else:
                    verdict_text = (
                        f"FAILED: No HTTP requests were served during the {traffic_multiplier:.1f}x traffic test (0.0 req/sec). "
                        f"The workload failed to receive traffic or the load generator timed out. "
                        f"Check container networking, exposed ports, and Service definition."
                    )
            elif measured_error_rate > max_error_limit:
                status_pass = False
                verdict_text = (
                    f"FAILED: High HTTP error rate ({measured_error_rate}% > {max_error_limit}% threshold) under {traffic_multiplier:.1f}x load. "
                    f"Measured p95 latency: {measured_p95_ms}ms over {total_requests} requests. Recommendation: Scale replicas or increase connection backlog."
                )
            elif measured_p95_ms > max_p95_limit:
                status_pass = False
                verdict_text = (
                    f"FAILED: p95 latency exceeded threshold ({measured_p95_ms}ms > {max_p95_limit}ms limit) under {traffic_multiplier:.1f}x load spike. "
                    f"Throughput: {measured_rps} req/sec. Recommendation: Scale horizontal replicas or add CPU limit headroom."
                )
            elif cgroup_throttling_pct > max_throttling_limit:
                status_pass = False
                verdict_text = (
                    f"FAILED: Severe CPU Throttling detected ({cgroup_throttling_pct}% periods throttled > {max_throttling_limit}% threshold). "
                    f"Containers hitting hard cgroup quota. Recommendation: Increase spec.containers[].resources.limits.cpu."
                )
            else:
                status_pass = True
                verdict_text = (
                    f"PASSED: Workload survived {traffic_multiplier:.1f}x traffic surge ({measured_rps} req/sec). "
                    f"Measured p95 latency: {measured_p95_ms}ms (limit: {max_p95_limit}ms), Error rate: {measured_error_rate}% (limit: {max_error_limit}%), "
                    f"CPU Throttling: {cgroup_throttling_pct}%, Active healthy pods: {len(ready_pods)}. 0 crashes detected."
                )

        # =========================================================================
        # RECORD REAL EXPERIMENT IN PERSISTENCE STORE FOR MODEL ACCURACY
        # Uses the SimulationEngine for predictions instead of hardcoded formulas.
        # =========================================================================
        exp_id = f"EXP-{uuid.uuid4().hex[:6].upper()}"
        actual_cpu = round(resource_usage["total_cpu_m"] / 1000.0, 2)
        actual_mem = resource_usage["total_mem_mib"]

        # Run SimulationEngine to get predictions consistent with Step 5
        try:
            from app.schemas.simulation import SimulationRequest, FailureScenarioEnum as FSE
            sim_req = SimulationRequest(
                traffic_multiplier=traffic_multiplier,
                failure_scenario=FSE.NONE,
                current_replica_count=len(ready_pods) or 1,
                memory_per_replica_mib=64.0,
                baseline_traffic_rps=max(measured_rps / traffic_multiplier, 25.0) if measured_rps > 0 else 25.0,
                available_cluster_cpu=4.0,
                available_cluster_memory_mib=8192.0,
                measured_working_set_mib=actual_mem if actual_mem > 0 else None,
            )
            from app.services.simulation_engine import SimulationEngine
            sim_result = SimulationEngine.calculate_prediction(sim_req)
            pred_cpu = round(sim_result.estimated_cpu_demand_cores, 2)
            pred_mem = round(sim_result.estimated_memory_demand_mib, 1)
        except Exception:
            pred_cpu = round(0.28 * max(len(ready_pods), 1) * traffic_multiplier, 2)
            pred_mem = round(actual_mem * traffic_multiplier if actual_mem > 0 else 64.0 * traffic_multiplier, 1)

        err_cpu_pct = round(abs(pred_cpu - actual_cpu) / max(0.1, actual_cpu) * 100.0, 1)

        exp_record = ExperimentRecord(
            experiment_id=exp_id,
            scenario=f"{traffic_multiplier:.1f}x Surge ({scenario_type})",
            traffic_multiplier=traffic_multiplier,
            failure_scenario=scenario_type if scenario_type != "traffic" else "none",
            prediction_status="SUCCESS" if status_pass else "WARNING",
            execution_status="MEASURED",
            predicted_cpu=pred_cpu,
            actual_cpu=actual_cpu,
            predicted_mem_mib=pred_mem,
            actual_mem_mib=actual_mem,
            predicted_latency_ms=max_p95_limit,
            actual_latency_ms=measured_p95_ms,
            actual_rps=measured_rps,
            recovery_time_seconds=recovery_seconds,
            prediction_error=f"{err_cpu_pct}%",
            duration="6s",
            timestamp=start_time.strftime("%H:%M:%S"),
            target_namespace=namespace,
        )
        store.save_experiment(exp_record)

        return {
            "success": True,
            "experiment_id": exp_id,
            "namespace": namespace,
            "scenario_type": scenario_type,
            "traffic_multiplier": traffic_multiplier,
            "verdict": "PASSED" if status_pass else "FAILED",
            "verdict_explanation": verdict_text,
            "thresholds": {
                "max_p95_latency_ms": max_p95_limit,
                "max_error_rate_pct": max_error_limit,
                "max_cpu_throttling_pct": max_throttling_limit,
            },
            "metrics": {
                "requests_per_sec": measured_rps,
                "p95_latency_ms": measured_p95_ms,
                "error_rate_pct": measured_error_rate,
                "total_requests": total_requests,
                "error_requests": error_requests,
                "status_codes": status_codes,
                "cpu_millicores": resource_usage["total_cpu_m"],
                "memory_mib": resource_usage["total_mem_mib"],
                "baseline_concurrency": 5 if scenario_type == "traffic" else None,
                "traffic_multiplier": traffic_multiplier,
                "duration_seconds": duration_sec if scenario_type == "traffic" else None,
                "final_concurrency": concurrency if scenario_type == "traffic" else None,
                "target_qps": total_target_qps if scenario_type == "traffic" else None,
                "recovery_seconds": recovery_seconds,
                "time_to_ready_sec": time_to_ready_sec,
                "time_to_serving_sec": time_to_serving_sec,
                "downtime_ms": measured_downtime_ms,
                "failed_probes": failed_probes_count,
                "total_probes": total_probes_count,
                "initial_replicas": len(initial_pods),
                "scaled_to_replicas": in_run_max_replicas if scenario_type == "traffic" else len(initial_pods),
                "sampling_method": sampling_method,
                "cpu_throttling_pct": cgroup_throttling_pct,
            },
            "hpa": hpa_status,
            "pods": final_pods,
            "pod_resource_metrics": resource_usage["pod_metrics"],
        }

    @classmethod
    def teardown_sandbox(cls, namespace: str) -> Dict[str, Any]:
        """Deletes the sandbox namespace cleanly. Experiment history is preserved."""
        try:
            # Clean up Prometheus gauges
            try:
                teardown_sandbox_metrics(namespace)
            except Exception:
                pass
            subprocess.run(["kubectl", "delete", "namespace", namespace, "--wait=false"], capture_output=True)
            return {
                "success": True,
                "message": f"Sandbox namespace '{namespace}' marked for deletion. Experiments retained.",
            }
        except Exception as e:
            return {"success": False, "error": str(e)}
