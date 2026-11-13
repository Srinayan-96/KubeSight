# KubeSight Local Quick Launch Script
# Starts Backend (8000), Product-API (8001), Order-API (8002), and Frontend (5173) in separate windows

$baseDir = "C:\Development\devops\ClusterTwin"
$pythonExe = "$baseDir\backend\.venv\Scripts\python.exe"

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "             Launching KubeSight Services                 " -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

# 1. Backend (8000)
Write-Host "[1/4] Starting Backend Gateway & Twin Engine (Port 8000)..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$baseDir\backend'; `$env:PYTHONPATH='.'; & '$pythonExe' -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload"

# 2. Product API (8001)
Write-Host "[2/4] Starting Product API Microservice (Port 8001)..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$baseDir\services\product-api'; `$env:PYTHONPATH='.'; & '$pythonExe' -m uvicorn app.main:app --host 127.0.0.1 --port 8001"

# 3. Order API (8002)
Write-Host "[3/4] Starting Order API Microservice (Port 8002)..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$baseDir\services\order-api'; `$env:PYTHONPATH='.'; & '$pythonExe' -m uvicorn app.main:app --host 127.0.0.1 --port 8002"

# 4. Frontend (5173)
Write-Host "[4/4] Starting Frontend Dashboard (Port 5173)..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$baseDir\frontend'; npm run dev"

Write-Host ""
Write-Host "All 4 services launched in separate windows!" -ForegroundColor Yellow
Write-Host "KubeSight UI:        http://localhost:5173" -ForegroundColor White
Write-Host "Backend API Docs:    http://localhost:8000/docs" -ForegroundColor White
Write-Host "Product API Docs:    http://localhost:8001/docs" -ForegroundColor White
Write-Host "Order API Docs:      http://localhost:8002/docs" -ForegroundColor White
Write-Host "Grafana Dashboard:   http://localhost:3001" -ForegroundColor White
Write-Host "==========================================================" -ForegroundColor Cyan
