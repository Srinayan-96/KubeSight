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

# 2. Build Frontend
Write-Host "[1/3] Building latest dashboard assets..." -ForegroundColor Yellow
Set-Location "$baseDir\frontend"
npx vite build

# 3. Launch Browser
Write-Host "[2/3] Launching web browser at http://localhost:8000 ..." -ForegroundColor Green
Start-Process "http://localhost:8000"

# 4. Start Backend Unified Engine
Write-Host "[3/3] Starting KubeSight Unified Engine on Port 8000..." -ForegroundColor Green
Write-Host ""
Write-Host "----------------------------------------------------------------------" -ForegroundColor DarkGray
Write-Host "  Dashboard UI:       http://localhost:8000" -ForegroundColor White
Write-Host "  Interactive Docs:   http://localhost:8000/docs" -ForegroundColor White
Write-Host "  Health Endpoint:    http://localhost:8000/health" -ForegroundColor White
Write-Host "----------------------------------------------------------------------" -ForegroundColor DarkGray
Write-Host ""
Write-Host "Press Ctrl+C anytime to stop." -ForegroundColor Yellow
Write-Host ""

Set-Location "$baseDir\backend"
$env:PYTHONPATH = "$baseDir\backend"
& "$baseDir\backend\.venv\Scripts\python.exe" -m uvicorn app.main:app --app-dir "$baseDir\backend" --host 127.0.0.1 --port 8000
