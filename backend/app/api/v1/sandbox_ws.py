"""WebSocket endpoints for live sandbox visualization and log streaming.

Two endpoints per sandbox namespace:
  WS /api/v1/ws/sandbox/{namespace}/pods
    - Streams pod status + resource usage JSON every 2 seconds.
    - Driven by real kubectl calls (DynamicSandboxManager.get_sandbox_pods +
      get_pod_resource_usage).
    - Closes automatically when namespace is gone or client disconnects.

  WS /api/v1/ws/sandbox/{namespace}/logs
    - Streams real kubectl events and pod logs as plain-text lines.
    - Runs: kubectl get events -n {ns} --watch
      and:  kubectl logs -n {ns} -l {app_label} --tail=20 --follow
    - Read-only. No interactive input is accepted.
    - Restricted to sandbox namespaces only (prefix 'sandbox-').
"""
import asyncio
import json
import subprocess
import threading
import queue
import logging
from typing import Optional

from fastapi import APIRouter, WebSocket, WebSocketDisconnect, HTTPException
from fastapi.websockets import WebSocketState

from app.services.dynamic_sandbox import DynamicSandboxManager
from app.services.sandbox_metrics import update_sandbox_metrics

logger = logging.getLogger("kubesight.ws")

router = APIRouter()

# ─── Safety guard ────────────────────────────────────────────────────────────

def _assert_sandbox_namespace(namespace: str) -> None:
    """Only allow WebSocket connections to sandbox-* namespaces.
    Prevents the WebSocket from being used to watch arbitrary cluster namespaces.
    """
    if not namespace.startswith("sandbox-"):
        raise HTTPException(
            status_code=403,
            detail=f"WebSocket access is restricted to sandbox namespaces (got '{namespace}').",
        )


# ─── Helper: check namespace still exists ────────────────────────────────────

def _namespace_exists(namespace: str) -> bool:
    try:
        result = subprocess.run(
            ["kubectl", "get", "namespace", namespace, "--ignore-not-found", "-o", "name"],
            capture_output=True, text=True, timeout=4,
        )
        return bool(result.stdout.strip())
    except Exception:
        return False


# ─── Endpoint 1: Live pod/resource stream ─────────────────────────────────────

@router.websocket("/sandbox/{namespace}/pods")
async def ws_sandbox_pods(websocket: WebSocket, namespace: str):
    """
    Streams real pod status and resource usage for a sandbox namespace.

    Message format (JSON):
    {
      "type": "pods",
      "namespace": "sandbox-abc123",
      "pods": [ { name, phase, ready, restarts, ip, node, terminated_reason, exit_code }, ... ],
      "resources": { total_cpu_m, total_mem_mib, pod_metrics: [...] },
      "timestamp": "HH:MM:SS"
    }

    Sends every 2 seconds. Sends { "type": "closed", "reason": "..." } before disconnecting.
    """
    _assert_sandbox_namespace(namespace)
    await websocket.accept()
    logger.info("WS pods connected: %s", namespace)

    import time as _time

    consecutive_missing = 0  # count how many polls found the namespace gone

    try:
        while True:
            if websocket.client_state != WebSocketState.CONNECTED:
                break

            # Check namespace still exists (every other cycle to avoid excess kubectl calls)
            if consecutive_missing > 0 or not _namespace_exists(namespace):
                consecutive_missing += 1
                if consecutive_missing >= 3:
                    # Namespace gone — close cleanly
                    await _safe_send_json(websocket, {
                        "type": "closed",
                        "reason": f"Sandbox namespace '{namespace}' no longer exists.",
                    })
                    break
            else:
                consecutive_missing = 0

            # Fetch real data from kubectl (runs in thread pool to not block event loop)
            loop = asyncio.get_event_loop()
            pods     = await loop.run_in_executor(None, DynamicSandboxManager.get_sandbox_pods,       namespace)
            resources = await loop.run_in_executor(None, DynamicSandboxManager.get_pod_resource_usage, namespace)

            # Update Prometheus gauges with live data
            update_sandbox_metrics(namespace, pods, resources)

            timestamp = _time.strftime("%H:%M:%S")
            await _safe_send_json(websocket, {
                "type":      "pods",
                "namespace": namespace,
                "pods":      pods,
                "resources": resources,
                "timestamp": timestamp,
            })

            await asyncio.sleep(2.0)

    except WebSocketDisconnect:
        logger.info("WS pods disconnected: %s", namespace)
    except Exception as e:
        logger.warning("WS pods error (%s): %s", namespace, e)
        await _safe_send_json(websocket, {"type": "error", "message": str(e)})
    finally:
        if websocket.client_state == WebSocketState.CONNECTED:
            await websocket.close()
        logger.info("WS pods closed: %s", namespace)


# ─── Endpoint 2: Log / event stream (read-only) ───────────────────────────────

@router.websocket("/sandbox/{namespace}/logs")
async def ws_sandbox_logs(websocket: WebSocket, namespace: str):
    """
    Streams kubectl events and pod logs for a sandbox namespace.

    Each message is a plain UTF-8 text line prefixed with the source:
      "[EVENTS] <line>"
      "[LOGS:<pod-name>] <line>"
      "[SYSTEM] <msg>"

    Read-only: any data sent by the client is ignored.
    Closes when the namespace is gone or the client disconnects.
    """
    _assert_sandbox_namespace(namespace)
    await websocket.accept()
    logger.info("WS logs connected: %s", namespace)

    line_queue: queue.Queue[Optional[str]] = queue.Queue(maxsize=512)
    procs: list[subprocess.Popen] = []

    def _stream_events():
        """Background thread: kubectl get events --watch"""
        try:
            proc = subprocess.Popen(
                ["kubectl", "get", "events", "-n", namespace, "--watch",
                 "--sort-by=.metadata.creationTimestamp"],
                stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                text=True, bufsize=1,
            )
            procs.append(proc)
            for line in iter(proc.stdout.readline, ""):
                if line_queue.full():
                    try:
                        line_queue.get_nowait()  # drop oldest to make room
                    except queue.Empty:
                        pass
                line_queue.put(f"[EVENTS] {line.rstrip()}")
        except Exception as e:
            line_queue.put(f"[EVENTS:ERROR] {e}")
        finally:
            line_queue.put(None)  # sentinel

    def _stream_pod_logs(pod_name: str):
        """Background thread: kubectl logs --follow for one pod"""
        try:
            proc = subprocess.Popen(
                ["kubectl", "logs", "-n", namespace, pod_name,
                 "--tail=30", "--follow", "--timestamps"],
                stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                text=True, bufsize=1,
            )
            procs.append(proc)
            for line in iter(proc.stdout.readline, ""):
                if line_queue.full():
                    try:
                        line_queue.get_nowait()
                    except queue.Empty:
                        pass
                line_queue.put(f"[LOG:{pod_name}] {line.rstrip()}")
        except Exception as e:
            line_queue.put(f"[LOG:{pod_name}:ERROR] {e}")

    # Start event watcher thread
    threading.Thread(target=_stream_events, daemon=True).start()

    # Start log follower threads for pods that are currently running
    loop = asyncio.get_event_loop()
    try:
        initial_pods = await loop.run_in_executor(
            None, DynamicSandboxManager.get_sandbox_pods, namespace
        )
        for pod in initial_pods:
            if pod.get("phase") in ("Running", "Pending"):
                threading.Thread(
                    target=_stream_pod_logs, args=(pod["name"],), daemon=True
                ).start()
    except Exception:
        pass

    line_queue.put("[SYSTEM] Log stream started. Watching events and pod logs…")

    def _kill_all():
        for p in procs:
            try:
                p.kill()
            except Exception:
                pass

    try:
        sentinel_count = 0
        while True:
            if websocket.client_state != WebSocketState.CONNECTED:
                break

            # Drain queue with a short sleep-based poll (non-blocking)
            try:
                line = line_queue.get(timeout=0.3)
                if line is None:
                    sentinel_count += 1
                    # Only stop if all launched threads have sent their sentinels
                    # (events thread sends one sentinel; log threads don't send sentinels)
                    if sentinel_count >= 1 and not _namespace_exists(namespace):
                        await _safe_send_text(websocket, "[SYSTEM] Namespace deleted — closing log stream.")
                        break
                    continue
                await _safe_send_text(websocket, line)
            except queue.Empty:
                # Heartbeat — keep connection alive
                await _safe_send_text(websocket, "[SYSTEM] ·")
                await asyncio.sleep(5.0)

    except WebSocketDisconnect:
        logger.info("WS logs disconnected: %s", namespace)
    except Exception as e:
        logger.warning("WS logs error (%s): %s", namespace, e)
    finally:
        _kill_all()
        if websocket.client_state == WebSocketState.CONNECTED:
            await websocket.close()
        logger.info("WS logs closed: %s", namespace)


# ─── Helpers ─────────────────────────────────────────────────────────────────

async def _safe_send_json(ws: WebSocket, payload: dict) -> None:
    """Send JSON without raising if the connection is already closed."""
    try:
        if ws.client_state == WebSocketState.CONNECTED:
            await ws.send_text(json.dumps(payload))
    except Exception:
        pass


async def _safe_send_text(ws: WebSocket, text: str) -> None:
    """Send plain text without raising if the connection is already closed."""
    try:
        if ws.client_state == WebSocketState.CONNECTED:
            await ws.send_text(text)
    except Exception:
        pass
