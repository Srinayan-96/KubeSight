import time
import subprocess
import yaml

job_yaml = """apiVersion: batch/v1
kind: Job
metadata:
  name: test-hey-job
  namespace: default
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
        - "3s"
        - "-c"
        - "5"
        - "http://kubernetes.default.svc.cluster.local:443"
"""

# Apply job
p = subprocess.run(["kubectl", "apply", "-f", "-"], input=job_yaml, text=True, capture_output=True)
print("Job apply:", p.returncode, p.stdout, p.stderr)

time.sleep(4)
# Get job pods
pods_p = subprocess.run(["kubectl", "get", "pods", "-l", "job-name=test-hey-job", "-o", "jsonpath={.items[0].metadata.name}"], text=True, capture_output=True)
pod_name = pods_p.stdout.strip()
print("Job pod name:", pod_name)

if pod_name:
    logs_p = subprocess.run(["kubectl", "logs", pod_name], text=True, capture_output=True)
    print("Job pod logs:\n", logs_p.stdout[:300])

# Delete job
subprocess.run(["kubectl", "delete", "job", "test-hey-job", "--wait=false"], capture_output=True)
