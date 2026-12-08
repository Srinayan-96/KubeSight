# KubeSight Unified 1-Click Platform Launcher (PowerShell)
$baseDir = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host "======================================================================" -ForegroundColor Cyan
Write-Host "          KUBESIGHT -- Kubernetes Digital Twin Platform               " -ForegroundColor Cyan
Write-Host "======================================================================" -ForegroundColor Cyan
Write-Host ""

# 1. Clean up stale port 8000 process if present
$portConns = Get-NetTCPConnection -LocalPort 8000 -ErrorAction SilentlyContinue
if ($portConns) {
    Write-Host "Releasing port 8000 from previous session..." -ForegroundColor Yellow
    foreach ($conn in $portConns) {
        Stop-Process -Id $conn.OwningProcess -Force -ErrorAction SilentlyContinue
    }
}

# 2. Ensure Minikube is running AND its API server is reachable
Write-Host "[1/5] Checking Minikube Kubernetes cluster..." -ForegroundColor Yellow
$minikubeStatus = minikube status 2>&1
if ($LASTEXITCODE -ne 0) {
    Write-Host "[INFO] Minikube is not running. Starting Minikube..." -ForegroundColor Yellow
    minikube start
    if ($LASTEXITCODE -ne 0) {
        Write-Host "[ERROR] minikube start failed. Is Docker Desktop / Hyper-V running?" -ForegroundColor Red
        pause; exit 1
    }
}

# Poll until kubectl cluster-info succeeds (API server ready)
Write-Host "[INFO] Waiting for Kubernetes API server to become ready..." -ForegroundColor Yellow
$retries = 0
while ($retries -lt 30) {
    kubectl cluster-info 2>&1 | Out-Null
    if ($LASTEXITCODE -eq 0) { break }
    $retries++
    if ($retries -ge 30) {
        Write-Host "[ERROR] API did not become ready after 60s. Check: minikube status" -ForegroundColor Red
        pause; exit 1
    }
    Start-Sleep -Seconds 2
}
Write-Host "[OK] Minikube cluster is running and API is reachable." -ForegroundColor Green

# Ensure kubectl context is minikube
kubectl config use-context minikube 2>&1 | Out-Null
Write-Host "[OK] kubectl context set to minikube." -ForegroundColor Green
Write-Host ""

# 3. Start Prometheus and Grafana
Write-Host "[2/5] Starting Prometheus (port 9090) and Grafana (port 3001)..." -ForegroundColor Yellow
Set-Location $baseDir
docker compose up -d prometheus grafana 2>&1 | Out-Null
if ($LASTEXITCODE -ne 0) {
    Write-Host "[WARN] docker compose up failed — Docker Desktop may not be running." -ForegroundColor Yellow
    Write-Host "       Prometheus and Grafana will show as offline in the UI." -ForegroundColor Yellow
    Write-Host "       Start them manually: docker compose up -d prometheus grafana" -ForegroundColor Yellow
} else {
    Write-Host "[OK] Prometheus: http://localhost:9090" -ForegroundColor Green
    Write-Host "[OK] Grafana:    http://localhost:3001  (login: admin / admin)" -ForegroundColor Green
}
Write-Host ""

# 4. Build Frontend
Write-Host "[3/5] Building latest dashboard assets..." -ForegroundColor Yellow
Set-Location "$baseDir\frontend"
npx vite build
if ($LASTEXITCODE -ne 0) {
    Write-Host "[ERROR] Vite build failed. Run: cd frontend; npm install" -ForegroundColor Red
    pause; exit 1
}

# 5. Launch Browser
Write-Host "[4/5] Launching web browser at http://localhost:8000 ..." -ForegroundColor Green
Start-Process "http://localhost:8000"

# 6. Start Backend Unified Engine
Write-Host "[5/5] Starting KubeSight Unified Engine on Port 8000..." -ForegroundColor Green
Write-Host ""
Write-Host "----------------------------------------------------------------------" -ForegroundColor DarkGray
Write-Host "  Dashboard UI:       http://localhost:8000" -ForegroundColor White
Write-Host "  Interactive Docs:   http://localhost:8000/docs" -ForegroundColor White
Write-Host "  Health Endpoint:    http://localhost:8000/health" -ForegroundColor White
Write-Host "  Prometheus:         http://localhost:9090" -ForegroundColor White
Write-Host "  Grafana:            http://localhost:3001  (admin / admin)" -ForegroundColor White
Write-Host "  Minikube context:   minikube" -ForegroundColor White
Write-Host "----------------------------------------------------------------------" -ForegroundColor DarkGray
Write-Host ""
Write-Host "Press Ctrl+C to stop the backend." -ForegroundColor Yellow
Write-Host "(Prometheus and Grafana keep running. Stop: docker compose stop prometheus grafana)" -ForegroundColor DarkGray
Write-Host ""

Set-Location "$baseDir\backend"
$env:PYTHONPATH = "$baseDir\backend"
& "$baseDir\backend\.venv\Scripts\python.exe" -m uvicorn app.main:app --app-dir "$baseDir\backend" --host 127.0.0.1 --port 8000
