import urllib.request
import json
import time
import subprocess

from app.services.dynamic_sandbox import DynamicSandboxManager

SAMPLE_YAML = """apiVersion: apps/v1
kind: Deployment
metadata:
  name: ttl-test-app
  labels:
    app: ttl-test-app
spec:
  replicas: 1
  selector:
    matchLabels:
      app: ttl-test-app
  template:
    metadata:
      labels:
        app: ttl-test-app
    spec:
      containers:
      - name: nginx
        image: nginx:alpine
        ports:
        - containerPort: 80
---
apiVersion: v1
kind: Service
metadata:
  name: ttl-test-app
spec:
  type: ClusterIP
  selector:
    app: ttl-test-app
  ports:
  - port: 80
    targetPort: 80
"""

def test_ttl_persistence_across_restart():
    print("=== Testing TTL Persistence Across Backend Restarts ===")

    # 1. Deploy sandbox
    res = DynamicSandboxManager.deploy_to_sandbox(SAMPLE_YAML)
    assert res["success"]
    ns = res["namespace"]
    print(f"Created persistent sandbox: {ns}")

    # 2. Query sandboxes before restart
    before = next(s for s in DynamicSandboxManager.list_sandboxes() if s["name"] == ns)
    print(f"Before restart:")
    print(f"  * Age: {before['age_seconds']}s")
    print(f"  * Created ISO: {before['created_at_iso']}")
    print(f"  * TTL Remaining: {before['ttl_remaining_seconds']}s")

    # 3. Simulate backend restart: create completely new fresh Python process querying API
    time.sleep(2)
    # Clear any Python module in-memory caches by invoking a separate python sub-process
    verify_cmd = [
        "python", "-c",
        f"""
import json
from app.services.dynamic_sandbox import DynamicSandboxManager
sandboxes = DynamicSandboxManager.list_sandboxes()
match = next((s for s in sandboxes if s['name'] == '{ns}'), None)
print(json.dumps(match))
"""
    ]
    sub = subprocess.run(
        ["backend\\.venv\\Scripts\\python.exe", "-c", f"""
import json, sys
sys.path.insert(0, 'backend')
from app.services.dynamic_sandbox import DynamicSandboxManager
sandboxes = DynamicSandboxManager.list_sandboxes()
match = next((s for s in sandboxes if s['name'] == '{ns}'), None)
print(json.dumps(match))
"""],
        capture_output=True,
        text=True
    )
    after = json.loads(sub.stdout.strip())
    print(f"After fresh process restart:")
    print(f"  * Age: {after['age_seconds']}s")
    print(f"  * Created ISO: {after['created_at_iso']}")
    print(f"  * TTL Remaining: {after['ttl_remaining_seconds']}s")

    assert after['created_at_iso'] == before['created_at_iso'], "Creation ISO changed after restart!"
    assert after['ttl_remaining_seconds'] <= before['ttl_remaining_seconds'], "TTL remaining did not decrease!"
    print("-> TTL persistence across restart VERIFIED!")

    # Teardown sandbox
    DynamicSandboxManager.teardown_sandbox(ns)

if __name__ == "__main__":
    test_ttl_persistence_across_restart()

