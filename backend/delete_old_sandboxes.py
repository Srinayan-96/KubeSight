from app.services.dynamic_sandbox import DynamicSandboxManager
import subprocess
import json

def cleanup_old_sandboxes():
    old = ["sandbox-0eda75", "sandbox-3b7a29"]
    for ns in old:
        print(f"Deleting {ns} through DynamicSandboxManager.teardown_sandbox...")
        res = DynamicSandboxManager.teardown_sandbox(ns)
        print(f"Result: {res}")

    # Wait 3 seconds and check namespaces
    import time
    time.sleep(3)
    out = subprocess.run(["kubectl", "get", "ns", "-o", "jsonpath={.items[*].metadata.name}"], capture_output=True, text=True).stdout
    remaining = out.split()
    print("Remaining namespaces in cluster:")
    for r in remaining:
        print(f"  - {r}")

if __name__ == "__main__":
    cleanup_old_sandboxes()

