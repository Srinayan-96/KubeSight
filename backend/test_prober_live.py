import subprocess
import time
import json
import threading

def test_cluster_prober():
    namespace = "test-single"
    svc_name = "single-app"
    svc_port = 80
    target_url = f"http://{svc_name}.{namespace}.svc.cluster.local:{svc_port}/"

    # 1. Start prober pod with sleep 60
    pod_name = "failover-prober"
    subprocess.run(["kubectl", "delete", "pod", pod_name, "-n", namespace, "--now"], capture_output=True)
    subprocess.run([
        "kubectl", "run", pod_name,
        f"--image=curlimages/curl:latest",
        f"-n", namespace,
        "--restart=Never",
        "--command", "--", "sleep", "60"
    ], capture_output=True)

    # Wait for prober to be Ready
    subprocess.run(["kubectl", "wait", f"--for=condition=Ready", f"pod/{pod_name}", f"-n", namespace, "--timeout=10s"], capture_output=True)

    # 2. Get initial pods
    res = subprocess.run(["kubectl", "get", "pods", "-n", namespace, "-l", "app=single-app", "-o", "json"], capture_output=True, text=True)
    data = json.loads(res.stdout)
    initial_pods = [p["metadata"]["name"] for p in data.get("items", [])]
    print(f"Initial pods ({len(initial_pods)}): {initial_pods}")
    target_pod = initial_pods[0]

    # 3. Stream probes
    # Probe every 100ms: loop 80 times (8 seconds)
    probe_cmd = f"""
    for i in $(seq 1 80); do
        CODE=$(curl -s -o /dev/null -w "%{{http_code}}" --connect-timeout 0.15 -m 0.2 {target_url} 2>/dev/null || echo "000")
        echo "$i $CODE"
        sleep 0.1
    done
    """
    exec_proc = subprocess.Popen(
        ["kubectl", "exec", "-i", pod_name, "-n", namespace, "--", "/bin/sh", "-c", probe_cmd],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        bufsize=1
    )

    probes = []
    def reader():
        for line in exec_proc.stdout:
            t = time.time()
            parts = line.strip().split()
            if len(parts) == 2 and parts[0].isdigit() and parts[1].isdigit():
                probes.append((t, int(parts[0]), int(parts[1])))

    r_thread = threading.Thread(target=reader)
    r_thread.start()

    # Wait 1.0s for baseline
    time.sleep(1.0)
    kill_t0 = time.time()
    print(f"Deleting pod {target_pod} (1 replica scenario)...")
    subprocess.run(["kubectl", "delete", "pod", target_pod, "-n", namespace, "--now"], capture_output=True)

    ready_time_s = None
    t_start = time.time()
    while time.time() - t_start < 10.0:
        time.sleep(0.1)
        check = subprocess.run(["kubectl", "get", "pods", "-n", namespace, "-l", "app=single-app", "-o", "json"], capture_output=True, text=True)
        try:
            pod_items = json.loads(check.stdout).get("items", [])
            for p in pod_items:
                if p["metadata"]["name"] != target_pod:
                    conds = {c["type"]: c["status"] for c in p.get("status", {}).get("conditions", [])}
                    if conds.get("Ready") == "True":
                        ready_time_s = time.time() - kill_t0
                        break
            if ready_time_s:
                break
        except Exception:
            pass

    r_thread.join(timeout=10)
    exec_proc.wait(timeout=5)
    subprocess.run(["kubectl", "delete", "pod", pod_name, "-n", namespace, "--now"], capture_output=True)

    print(f"Collected {len(probes)} probes.")
    # Probes after kill
    after_kill = [p for p in probes if p[0] >= kill_t0]
    failed = [p for p in after_kill if p[2] != 200]
    successes = [p for p in after_kill if p[2] == 200]

    first_success = successes[0] if successes else None
    time_to_serving_s = (first_success[0] - kill_t0) if first_success else None

    downtime_s = 0.0
    if failed:
        first_fail_t = failed[0][0]
        # find first success after first fail
        succ_after = [p for p in after_kill if p[0] > first_fail_t and p[2] == 200]
        if succ_after:
            downtime_s = succ_after[0][0] - first_fail_t
        else:
            downtime_s = after_kill[-1][0] - first_fail_t

    print(f"Failed probes: {len(failed)}")
    print(f"Measured downtime: {round(downtime_s * 1000, 1)} ms ({round(downtime_s, 2)} s)")
    print(f"Time to serving: {round(time_to_serving_s, 2) if time_to_serving_s else 'None'} s")
    print(f"Time to ready: {round(ready_time_s, 2) if ready_time_s else 'None'} s")

if __name__ == "__main__":
    test_cluster_prober()
