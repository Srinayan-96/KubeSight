# KubeSight Launcher Script
# Default: Unified Single-Window Mode (Dashboard + Backend on Port 8000)

$baseDir = "C:\Development\devops\ClusterTwin"
$pythonExe = "$baseDir\backend\.venv\Scripts\python.exe"

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "             Launching KubeSight Platform                 " -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host ""

# Check dist
if (-not (Test-Path "$baseDir\frontend\dist\index.html")) {
    Write-Host "Building dashboard..." -ForegroundColor Yellow
    Set-Location "$baseDir\frontend"
    npx vite build
}

Write-Host "Launching KubeSight at http://localhost:8000 ..." -ForegroundColor Green
Start-Process "http://localhost:8000"

Set-Location "$baseDir\backend"
$env:PYTHONPATH = "$baseDir\backend"
& $pythonExe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
