@echo off
title KubeSight Platform
cls
echo ======================================================================
echo           KUBESIGHT -- Kubernetes Digital Twin Platform               
echo ======================================================================
echo.

REM ── Step 1: Ensure Minikube is running AND its API is ready ──────────────
echo [1/5] Checking Minikube Kubernetes cluster...
minikube status >nul 2>&1
if %errorlevel% neq 0 (
    echo [INFO] Minikube is not running. Starting Minikube...
    minikube start
    if %errorlevel% neq 0 (
        echo [ERROR] minikube start failed. Is Docker Desktop / Hyper-V running?
        pause
        exit /b 1
    )
)

REM Poll until kubectl cluster-info succeeds — API server is genuinely ready.
REM minikube start returns BEFORE the apiserver accepts connections.
echo [INFO] Waiting for Kubernetes API server to become ready...
set /a retries=0
:WAIT_LOOP
kubectl cluster-info >nul 2>&1
if %errorlevel% equ 0 goto API_READY
set /a retries+=1
if %retries% geq 30 (
    echo [ERROR] Kubernetes API did not become ready after 60s.
    echo         Check: minikube status   and   kubectl cluster-info
    pause
    exit /b 1
)
timeout /t 2 /nobreak >nul
goto WAIT_LOOP

:API_READY
echo [OK] Minikube cluster is running and API is reachable.
echo.

REM ── Step 2: Ensure kubectl context is minikube ───────────────────────────
kubectl config use-context minikube >nul 2>&1

REM ── Step 3: Start Prometheus and Grafana ─────────────────────────────────
echo [2/5] Starting Prometheus (port 9090) and Grafana (port 3001)...
docker compose up -d prometheus grafana 2>&1
if %errorlevel% neq 0 (
    echo [WARN] docker compose up failed — Docker Desktop may not be running.
    echo        Prometheus and Grafana will show as offline in the UI.
    echo        Start them manually with: docker compose up -d prometheus grafana
) else (
    echo [OK] Prometheus: http://localhost:9090
    echo [OK] Grafana:    http://localhost:3001  ^(login: admin / admin^)
)
echo.

REM ── Step 4: Build frontend ───────────────────────────────────────────────
echo [3/5] Freeing port 8000 and building latest dashboard...
for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":8000" ^| findstr "LISTENING"') do taskkill /f /pid %%a >nul 2>&1

cd /d "%~dp0frontend"
call npx vite build
if %errorlevel% neq 0 (
    echo [ERROR] Vite build failed. Run:  cd frontend ^&^& npm install
    pause
    exit /b %errorlevel%
)
echo.

REM ── Step 5: Launch browser + backend ─────────────────────────────────────
echo [4/5] Launching web browser at http://localhost:8000 ...
start "" http://localhost:8000
echo.

echo [5/5] Starting KubeSight Unified Engine (FastAPI on port 8000)...
echo.
echo ----------------------------------------------------------------------
echo  Dashboard UI:       http://localhost:8000
echo  Interactive Docs:   http://localhost:8000/docs
echo  Health Endpoint:    http://localhost:8000/health
echo  Prometheus:         http://localhost:9090
echo  Grafana:            http://localhost:3001  (admin / admin)
echo  Minikube context:   minikube
echo ----------------------------------------------------------------------
echo.
echo Press Ctrl+C anytime to stop KubeSight.
echo (Note: Prometheus and Grafana keep running after Ctrl+C.
echo  Stop them with: docker compose stop prometheus grafana)
echo.
cd /d "%~dp0backend"
set PYTHONPATH=%~dp0backend
"%~dp0backend\.venv\Scripts\python.exe" -m uvicorn app.main:app --app-dir "%~dp0backend" --host 127.0.0.1 --port 8000
pause
