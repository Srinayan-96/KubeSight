import urllib.request
import json
import time

BASE_URL = "http://127.0.0.1:8000"

def test_all():
    print("==================================================")
    print("STARTING FULL END-TO-END VERIFICATION")
    print("==================================================")

    # -------------------------------------------------------------------------
    # ITEM 5: SANDBOX LIFECYCLE (List & Quota & Labels)
    # -------------------------------------------------------------------------
    print("\n[VERIFY ITEM 5] Testing Sandbox Lifecycle...")
    req = urllib.request.Request(f"{BASE_URL}/api/v1/workload/sandboxes")
    with urllib.request.urlopen(req) as resp:
        data = json.loads(resp.read().decode())
        sandboxes = data.get("sandboxes", [])
        print(f"-> Active Sandboxes: {len(sandboxes)}")
        for s in sandboxes[:3]:
            print(f"   * Name: {s['name']}, Age: {s['age_human']}, Status: {s['status']}, Pods: {s['ready_pods']}/{s['pods_count']}, TTL Left: {s['ttl_remaining_seconds']}s")

    # Pick an active sandbox or deploy a fresh one
    target_ns = sandboxes[0]["name"] if sandboxes else None

    # Check quota & labels of target_ns
    if target_ns:
        import subprocess
        ns_json = json.loads(subprocess.run(["kubectl", "get", "ns", target_ns, "-o", "json"], capture_output=True, text=True).stdout)
        labels = ns_json.get("metadata", {}).get("labels", {})
        print(f"-> Namespace {target_ns} Labels: owner={labels.get('owner')}, created-at={labels.get('created-at')}")

        quota_proc = subprocess.run(["kubectl", "get", "resourcequota", "-n", target_ns, "-o", "json"], capture_output=True, text=True)
        if quota_proc.returncode == 0 and json.loads(quota_proc.stdout).get("items"):
            q = json.loads(quota_proc.stdout)["items"][0]["spec"]["hard"]
            print(f"-> ResourceQuota in {target_ns}: CPU={q.get('limits.cpu')}, Memory={q.get('limits.memory')}, Pods={q.get('pods')}")
        else:
            print(f"-> ResourceQuota: None")

    # -------------------------------------------------------------------------
    # ITEM 4: STEP 5 422 FIX & ENGINE DOCUMENTATION
    # -------------------------------------------------------------------------
    print("\n[VERIFY ITEM 4] Testing Step 5 Simulation (Low Memory 64MiB & 0 RPS)...")
    sim_payload = {
        "traffic_multiplier": 3.0,
        "failure_scenario": "none",
        "memory_per_replica_mib": 64,  # Below previous 256Mi limit
        "baseline_traffic_rps": 0.0,   # Was rejected by gt=0.0
        "current_replica_count": 2,
        "available_cluster_cpu": 4.0,
        "available_cluster_memory_mib": 8192.0
    }
    sim_req = urllib.request.Request(
        f"{BASE_URL}/api/v1/simulations",
        data=json.dumps(sim_payload).encode(),
        headers={"Content-Type": "application/json"}
    )
    with urllib.request.urlopen(sim_req) as resp:
        sim_data = json.loads(resp.read().decode())
        print(f"-> Status: {resp.status} OK (No 422!)")
        print(f"-> Estimated Mem: {sim_data['estimated_memory_demand_mib']} MiB (Derived directly from {sim_payload['memory_per_replica_mib']}Mi limit)")
        print(f"-> Baseline Mem: {sim_data['baseline_memory_mib']} MiB")
        constants = sim_data.get("engine_constants", {})
        print(f"-> Documented Engine Constants:")
        for k, v in constants.items():
            print(f"   * {k}: {v['value']} {v['unit']} -> {v['description']}")

    # -------------------------------------------------------------------------
    # ITEM 3: TRAFFIC TEST WITH SAMPLING & THRESHOLDS
    # -------------------------------------------------------------------------
    if target_ns:
        print(f"\n[VERIFY ITEM 3] Running Traffic Test against {target_ns} with custom thresholds...")
        traffic_payload = {
            "namespace": target_ns,
            "scenario_type": "traffic",
            "traffic_multiplier": 1.5,
            "thresholds": {
                "max_p95_latency_ms": 250.0,
                "max_error_rate_pct": 5.0,
                "max_cpu_throttling_pct": 20.0
            }
        }
        test_req = urllib.request.Request(
            f"{BASE_URL}/api/v1/workload/test",
            data=json.dumps(traffic_payload).encode(),
            headers={"Content-Type": "application/json"}
        )
        with urllib.request.urlopen(test_req) as resp:
            t_data = json.loads(resp.read().decode())
            print(f"-> Traffic Test Verdict: {t_data['verdict']}")
            print(f"-> Explanation: {t_data['verdict_explanation']}")
            m = t_data['metrics']
            print(f"-> Metrics: RPS={m['requests_per_sec']}, p95={m['p95_latency_ms']}ms, Error={m['error_rate_pct']}%, Peak CPU={m['cpu_millicores']}m, Peak Mem={m['memory_mib']}MiB")
            print(f"-> Sampling Method: {m.get('sampling_method')}")
            print(f"-> CGroup Throttling: {m.get('cpu_throttling_pct')}%")

    # -------------------------------------------------------------------------
    # ITEM 2: POD CRASH TEST (1-replica vs 2-replica)
    # -------------------------------------------------------------------------
    if target_ns:
        print(f"\n[VERIFY ITEM 2] Running Pod Crash Chaos Test with 100ms Probing against {target_ns}...")
        pod_payload = {
            "namespace": target_ns,
            "scenario_type": "pod_failure",
            "traffic_multiplier": 1.0
        }
        pod_req = urllib.request.Request(
            f"{BASE_URL}/api/v1/workload/test",
            data=json.dumps(pod_payload).encode(),
            headers={"Content-Type": "application/json"}
        )
        with urllib.request.urlopen(pod_req) as resp:
            p_data = json.loads(resp.read().decode())
            print(f"-> Pod Crash Verdict: {p_data['verdict']}")
            print(f"-> Explanation: {p_data['verdict_explanation']}")
            pm = p_data['metrics']
            print(f"-> Time-to-Ready: {pm.get('time_to_ready_sec')}s")
            print(f"-> Time-to-Serving: {pm.get('time_to_serving_sec')}s")
            print(f"-> Measured Downtime: {pm.get('downtime_ms')}ms")
            print(f"-> Dropped Requests during kill: {pm.get('failed_probes')} / {pm.get('total_probes')}")

    print("\n==================================================")
    print("VERIFICATION COMPLETE")
    print("==================================================")

if __name__ == "__main__":
    test_all()
