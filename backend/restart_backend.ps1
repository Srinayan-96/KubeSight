$p = Get-NetTCPConnection -LocalPort 8000 -ErrorAction SilentlyContinue
if ($p) {
    foreach ($item in $p) {
        Stop-Process -Id $item.OwningProcess -Force -ErrorAction SilentlyContinue
    }
}
Start-Sleep -Seconds 1
& "C:\Development\devops\ClusterTwin\backend\.venv\Scripts\python.exe" -m uvicorn app.main:app --app-dir "C:\Development\devops\ClusterTwin\backend" --host 127.0.0.1 --port 8000 --reload
