import requests
import json
import time

BASE_URL = "http://127.0.0.1:8000/api/v1/workload"
samples = requests.get(f"{BASE_URL}/samples").json()

# Test Fragile with Pod Failure
print("Deploying fragile...")
dep = requests.post(f"{BASE_URL}/deploy", json={"yaml_content": samples["fragile"]["yaml"]}).json()
ns = dep["namespace"]
print("Namespace:", ns, "Pods:", [p["name"] for p in dep.get("pods", [])])

print("Testing Pod Failure Scenario on Fragile...")
test_res = requests.post(f"{BASE_URL}/test", json={
    "namespace": ns,
    "scenario_type": "pod_failure",
    "traffic_multiplier": 1.0
}).json()
print("Verdict:", test_res.get("verdict"))
print("Explanation:", test_res.get("verdict_explanation"))
print("Metrics:", test_res.get("metrics"))

requests.delete(f"{BASE_URL}/teardown?namespace={ns}")
print("Torn down.")
