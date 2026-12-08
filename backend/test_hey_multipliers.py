import subprocess
import time
import re

def run_hey(multiplier):
    namespace = "sandbox-a9cf5e"
    target_url = "http://web-service-basic.sandbox-a9cf5e.svc.cluster.local:80/"
    baseline_concurrency = 5
    concurrency = max(2, int(baseline_concurrency * multiplier))
    qps_per_worker = max(10, int(25 * multiplier))
    duration_sec = 6

    print(f"\n--- Running Hey Load Test at {multiplier}x ---")
    print(f"Parameters: Concurrency={concurrency} (baseline={baseline_concurrency}), QPS/worker={qps_per_worker}, Duration={duration_sec}s, Target={target_url}")

    job_name = f"hey-bench-{int(multiplier)}x"
    subprocess.run(["kubectl", "delete", "job", job_name, "-n", namespace, "--wait=false"], capture_output=True)
    time.sleep(1)

    manifest = f"""apiVersion: batch/v1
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
    subprocess.run(["kubectl", "apply", "-n", namespace, "-f", "-"], input=manifest, text=True, capture_output=True)
    time.sleep(duration_sec + 2)

    logs = subprocess.run(["kubectl", "logs", f"job.batch/{job_name}", "-n", namespace], text=True, capture_output=True).stdout
    subprocess.run(["kubectl", "delete", "job", job_name, "-n", namespace, "--wait=false"], capture_output=True)

    m_rps = re.search(r"Requests/sec:\s+([\d\.]+)", logs)
    m_p95 = re.search(r"95%\s+in\s+([\d\.]+)\s+secs", logs)
    rps = float(m_rps.group(1)) if m_rps else 0.0
    p95_ms = float(m_p95.group(1)) * 1000.0 if m_p95 else 0.0

    print(f"Results at {multiplier}x: RPS={rps}, p95={p95_ms:.2f}ms")
    # print summary latency lines from hey
    for line in logs.splitlines():
        if "latency" in line.lower() or "50%" in line or "90%" in line or "95%" in line or "99%" in line or "Fastest" in line or "Slowest" in line:
            print("   " + line.strip())

if __name__ == "__main__":
    run_hey(3.0)
    run_hey(10.0)

