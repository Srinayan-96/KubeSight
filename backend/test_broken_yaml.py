broken_yaml = """apiVersion: apps/v1beta1 # Error 1: Deprecated API version (should be apps/v1)
kind: Deployment
metadata:
  name: Broken_App_Name # Error 2: Uppercase letters and underscores are invalid in DNS subdomains
  labels:
    app: web-app
spec:
  replicas: "3" # Error 3: String instead of an integer
  selector:
    matchLabels:
      app: frontend # Error 4: Mismatch with template labels below (frontend vs web-app)
  template:
    metadata:
      labels:
        app: web-app
    spec:
      containers:
      - name: nginx-container
        image: nginx:latest
        ports:
        - containerPort: 80
        resources:
          limits:
            memory: "128Mi"
            cpu: "500m"
          requests:
            memory: "256Mi" # Error 5: Request exceeds limit (256Mi > 128Mi)
            cpu: "250m"
      - name: sidecar-logger
          image: busybox # Error 6: Bad YAML indentation (over-indented under name)
          command: ["sh", "-c", "echo Hello"]

---
apiVersion: v1
kind: Service
metadata:
  name: web-service
spec:
  type: NodePort
  selector:
    app: web-app
  ports:
    - protocol: TCP
      port: 80
      targetPort: 8080 # Error 7: Container listens on port 80, not 8080
      nodePort: 80 # Error 8: NodePort must be in the 30000-32767 range
"""

import yaml

print("Testing direct yaml.safe_load_all:")
try:
    docs = list(yaml.safe_load_all(broken_yaml))
    print("Parsed count:", len(docs))
except Exception as e:
    print("Caught error:", type(e), e)
