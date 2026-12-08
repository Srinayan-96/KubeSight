from app.services.dynamic_sandbox import DynamicSandboxManager
from app.services.manifest_validator import ManifestValidator
import subprocess
import json
import time

SAMPLE_YAML = """apiVersion: apps/v1
kind: Deployment
metadata:
  name: test-app
  labels:
    app: test-app
spec:
  replicas: 1
  selector:
    matchLabels:
      app: test-app
  template:
    metadata:
      labels:
        app: test-app
    spec:
      containers:
      - name: nginx
        image: nginx:alpine
        ports:
        - containerPort: 80
        resources:
          requests:
            cpu: 100m
            memory: 64Mi
          limits:
            cpu: 500m
            memory: 64Mi
---
apiVersion: v1
kind: Service
metadata:
  name: test-app
spec:
  type: ClusterIP
  selector:
    app: test-app
  ports:
  - port: 80
    targetPort: 80
"""

def test_sandbox_labels_quota_cap():
    print("=== Testing Item A: Sandbox Creation, Labels, Quota, and Cap ===")

    # 1. Deploy fresh sandbox
    res = DynamicSandboxManager.deploy_to_sandbox(SAMPLE_YAML)
    assert res["success"], f"Deploy failed: {res}"
    ns = res["namespace"]
    print(f"-> Created Sandbox: {ns}")

    # 2. Inspect Namespace Labels & Annotations directly from Kubernetes
    ns_raw = subprocess.run(["kubectl", "get", "ns", ns, "-o", "json"], capture_output=True, text=True).stdout
    ns_data = json.loads(ns_raw)
    labels = ns_data.get("metadata", {}).get("labels", {})
    annotations = ns_data.get("metadata", {}).get("annotations", {})

    print(f"-> Labels in K8s: {json.dumps(labels, indent=2)}")
    print(f"-> Annotations in K8s: {json.dumps(annotations, indent=2)}")

    assert labels.get("owner") == "kubesight", f"Missing owner label: {labels}"
    assert labels.get("managed-by") == "clustertwin", f"Missing managed-by label: {labels}"
    assert labels.get("ttl-seconds") == "7200", f"Missing ttl-seconds label: {labels}"
    assert "created-at" in labels, f"Missing created-at label: {labels}"
    assert "created-at" in annotations, f"Missing created-at annotation: {annotations}"

    # 3. Inspect ResourceQuota
    quota_raw = subprocess.run(["kubectl", "get", "resourcequota", "sandbox-quota", "-n", ns, "-o", "json"], capture_output=True, text=True).stdout
    quota_data = json.loads(quota_raw)
    hard = quota_data.get("spec", {}).get("hard", {})
    print(f"-> ResourceQuota in K8s: {hard}")
    assert hard.get("limits.cpu") == "4"
    assert hard.get("limits.memory") == "4Gi"
    assert hard.get("pods") == "10"

    # 4. Inspect LimitRange
    lr_raw = subprocess.run(["kubectl", "get", "limitrange", "sandbox-limits", "-n", ns, "-o", "json"], capture_output=True, text=True).stdout
    lr_data = json.loads(lr_raw)
    limits = lr_data.get("spec", {}).get("limits", [])[0]
    print(f"-> LimitRange in K8s: default={limits.get('default')}, defaultRequest={limits.get('defaultRequest')}")
    assert limits.get("default", {}).get("memory") == "256Mi"

    # 5. Inspect list_sandboxes output
    s_list = DynamicSandboxManager.list_sandboxes()
    match = next((s for s in s_list if s["name"] == ns), None)
    assert match is not None, f"Sandbox {ns} not found in list_sandboxes!"
    print(f"-> list_sandboxes entry: {match}")
    print(f"   * Owner: {match['owner']}")
    print(f"   * Created ISO: {match['created_at_iso']}")
    print(f"   * TTL Remaining: {match['ttl_remaining_seconds']}s")
    print(f"   * Managed By: {match['managed_by']}")

    # 6. Test Max Concurrency Cap rejection
    print("\n--- Testing Concurrent Sandbox Cap Enforcement ---")
    orig_cap = DynamicSandboxManager.MAX_CONCURRENT_SANDBOXES
    try:
        # Set cap to current count so next creation must be rejected
        DynamicSandboxManager.MAX_CONCURRENT_SANDBOXES = len(s_list)
        print(f"Configured temporary test cap: {DynamicSandboxManager.MAX_CONCURRENT_SANDBOXES}")
        cap_res = DynamicSandboxManager.deploy_to_sandbox(SAMPLE_YAML)
        print(f"Deploy attempt with cap full: {cap_res}")
        assert not cap_res["success"], "Expected cap rejection but deploy succeeded!"
        assert "Active sandbox limit reached" in cap_res["error"]
        print("-> Cap rejection verified successfully!")
    finally:
        DynamicSandboxManager.MAX_CONCURRENT_SANDBOXES = orig_cap
        print(f"Restored default MAX_CONCURRENT_SANDBOXES = {DynamicSandboxManager.MAX_CONCURRENT_SANDBOXES}")

    # 7. Clean up test sandbox
    print(f"\nDeleting test sandbox {ns}...")
    DynamicSandboxManager.teardown_sandbox(ns)

if __name__ == "__main__":
    test_sandbox_labels_quota_cap()

