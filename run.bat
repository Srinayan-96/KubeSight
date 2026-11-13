@echo off
title KubeSight Platform
cls
echo ======================================================================
echo           KUBESIGHT -- Kubernetes Digital Twin Platform               
echo ======================================================================
echo.
echo [1/3] Freeing port 8000 and building latest dashboard...
for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":8000" ^| findstr "LISTENING"') do taskkill /f /pid %%a >nul 2>&1

cd /d "%~dp0frontend"
call npx vite build
if %errorlevel% neq 0 (
    echo [ERROR] Vite build failed!
    pause
    exit /b %errorlevel%
)
echo.
echo [2/3] Launching web browser at http://localhost:8000 ...
start "" http://localhost:8000
echo.
echo [3/3] Starting KubeSight Unified Twin Engine (FastAPI on Port 8000)...
echo.
echo ----------------------------------------------------------------------
echo  Dashboard UI:       http://localhost:8000
echo  Interactive Docs:   http://localhost:8000/docs
echo  Health Endpoint:    http://localhost:8000/health
echo ----------------------------------------------------------------------
echo.
echo Press Ctrl+C anytime to stop KubeSight.
echo.
cd /d "%~dp0backend"
set PYTHONPATH=%~dp0backend
"%~dp0backend\.venv\Scripts\python.exe" -m uvicorn app.main:app --app-dir "%~dp0backend" --host 127.0.0.1 --port 8000
pause
