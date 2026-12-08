import requests
import json
import subprocess
import time

BASE_URL = "http://127.0.0.1:8000/api/v1/workload"

# 1. Fetch samples
samples = requests.get(f"{BASE_URL}/samples").json()
fragile_yaml = samples["fragile"]["yaml"]
prod_yaml = samples["production"]["yaml"]

print("======================================================================")
print("TESTING FRAGILE SAMPLE THROUGH PIPELINE")
print("======================================================================")
val_fragile = requests.post(f"{BASE_URL}/validate", json={"yaml_content": fragile_yaml}).json()
print("Fragile Valid:", val_fragile["valid"], "Errors:", len(val_fragile["errors"]))

deploy_fragile = requests.post(f"{BASE_URL}/deploy", json={"yaml_content": fragile_yaml}).json()
ns_fragile = deploy_fragile["namespace"]
print("Fragile Sandbox Namespace:", ns_fragile)
print("Initial Pods:")
for p in deploy_fragile.get("pods", []):
    print(f"  - {p['name']} | Phase: {p['phase']} | IP: {p['ip']} | Ready: {p['ready']}")

# Run raw kubectl commands for proof
print("\n[CLI PROOF] kubectl get ns:")
p_ns = subprocess.run(["kubectl", "get", "ns"], text=True, capture_output=True)
print("\n".join([line for line in p_ns.stdout.splitlines() if "sandbox" in line or "NAME" in line]))

print(f"\n[CLI PROOF] kubectl get pods -n {ns_fragile}:")
p_pods = subprocess.run(["kubectl", "get", "pods", "-n", ns_fragile, "-o", "wide"], text=True, capture_output=True)
print(p_pods.stdout)

print(f"Executing 3x Load Spike Test on {ns_fragile}...")
test_fragile = requests.post(f"{BASE_URL}/test", json={
    "namespace": ns_fragile,
    "scenario_type": "traffic",
    "traffic_multiplier": 3.0
}).json()
print("Fragile Test Verdict:", test_fragile.get("verdict"))
print("Verdict Explanation:", test_fragile.get("verdict_explanation"))
print("Metrics:", json.dumps(test_fragile.get("metrics"), indent=2))

# Cleanup fragile
requests.delete(f"{BASE_URL}/teardown?namespace={ns_fragile}")
print(f"Torn down {ns_fragile}")

print("\n======================================================================")
print("TESTING PRODUCTION HARDENED SAMPLE THROUGH PIPELINE")
print("======================================================================")
val_prod = requests.post(f"{BASE_URL}/validate", json={"yaml_content": prod_yaml}).json()
print("Prod Valid:", val_prod["valid"], "Errors:", len(val_prod["errors"]))

deploy_prod = requests.post(f"{BASE_URL}/deploy", json={"yaml_content": prod_yaml}).json()
ns_prod = deploy_prod["namespace"]
print("Prod Sandbox Namespace:", ns_prod)
print("Initial Pods:")
for p in deploy_prod.get("pods", []):
    print(f"  - {p['name']} | Phase: {p['phase']} | IP: {p['ip']} | Ready: {p['ready']}")

print(f"\n[CLI PROOF] kubectl get pods -n {ns_prod}:")
p_pods_prod = subprocess.run(["kubectl", "get", "pods", "-n", ns_prod, "-o", "wide"], text=True, capture_output=True)
print(p_pods_prod.stdout)

print(f"Executing 3x Load Spike Test on {ns_prod}...")
test_prod = requests.post(f"{BASE_URL}/test", json={
    "namespace": ns_prod,
    "scenario_type": "traffic",
    "traffic_multiplier": 3.0
}).json()
print("Prod Test Verdict:", test_prod.get("verdict"))
print("Verdict Explanation:", test_prod.get("verdict_explanation"))
print("Metrics:", json.dumps(test_prod.get("metrics"), indent=2))

# Cleanup prod
requests.delete(f"{BASE_URL}/teardown?namespace={ns_prod}")
print(f"Torn down {ns_prod}")
