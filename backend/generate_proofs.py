import requests
import json
import subprocess
import time

BASE_URL = "http://127.0.0.1:8000/api/v1/workload"

# Fetch sample YAMLs
samples = requests.get(f"{BASE_URL}/samples").json()

print("================================================================================")
print("PROOF 1: RAW JSON RESPONSE OF /api/v1/workload/validate FOR BROKEN YAML (8 ERRORS)")
print("================================================================================")
val_broken = requests.post(f"{BASE_URL}/validate", json={"yaml_content": samples["broken"]["yaml"]}).json()
print(json.dumps(val_broken, indent=2))

print("\n================================================================================")
print("PROOF 2 & 3: PRODUCTION HARDENED SAMPLE (DEPLOY, KUBECTL CLI, LOAD TEST, VERDICT)")
print("================================================================================")
dep_prod = requests.post(f"{BASE_URL}/deploy", json={"yaml_content": samples["production"]["yaml"]}).json()
ns_prod = dep_prod["namespace"]
print(f"Created Sandbox Namespace: {ns_prod}")

print(f"\n[CLI PROOF] kubectl get ns | grep {ns_prod}:")
p_ns = subprocess.run(["kubectl", "get", "ns"], text=True, capture_output=True)
for line in p_ns.stdout.splitlines():
    if ns_prod in line or "NAME" in line:
        print("  ", line)

print(f"\n[CLI PROOF] kubectl get pods -n {ns_prod} -o wide:")
p_pods = subprocess.run(["kubectl", "get", "pods", "-n", ns_prod, "-o", "wide"], text=True, capture_output=True)
print(p_pods.stdout)

print(f"Running In-Cluster 3x Traffic Surge Test via 'hey' Job against {ns_prod}...")
test_prod = requests.post(f"{BASE_URL}/test", json={
    "namespace": ns_prod,
    "scenario_type": "traffic",
    "traffic_multiplier": 3.0
}).json()
print("Raw Load Test Result:")
print(json.dumps(test_prod, indent=2))

requests.delete(f"{BASE_URL}/teardown?namespace={ns_prod}")
print(f"Cleaned up {ns_prod}")

print("\n================================================================================")
print("PROOF 4: FRAGILE SAMPLE (CHAOS POD FAILURE TEST SHOWING OUTAGE DIFFERENCE)")
print("================================================================================")
dep_fragile = requests.post(f"{BASE_URL}/deploy", json={"yaml_content": samples["fragile"]["yaml"]}).json()
ns_fragile = dep_fragile["namespace"]
print(f"Created Fragile Sandbox Namespace: {ns_fragile}")

print(f"\n[CLI PROOF] kubectl get pods -n {ns_fragile} -o wide:")
p_pods_fragile = subprocess.run(["kubectl", "get", "pods", "-n", ns_fragile, "-o", "wide"], text=True, capture_output=True)
print(p_pods_fragile.stdout)

print(f"Running Chaos Pod Failure Test against single-replica {ns_fragile}...")
test_fragile = requests.post(f"{BASE_URL}/test", json={
    "namespace": ns_fragile,
    "scenario_type": "pod_failure",
    "traffic_multiplier": 1.0
}).json()
print("Raw Chaos Test Result:")
print(json.dumps(test_fragile, indent=2))

requests.delete(f"{BASE_URL}/teardown?namespace={ns_fragile}")
print(f"Cleaned up {ns_fragile}")
