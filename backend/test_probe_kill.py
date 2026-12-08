import subprocess
import time
import urllib.request
import socket
import threading

def test_probing():
    # Pick a free port
    s = socket.socket()
    s.bind(('', 0))
    port = s.getsockname()[1]
    s.close()

    proc = subprocess.Popen(["kubectl", "port-forward", "svc/hardened-service", f"{port}:80", "-n", "sandbox-0eda75"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1.2)

    probes = []
    stop_event = threading.Event()

    def probe_loop():
        while not stop_event.is_set():
            t0 = time.time()
            success = False
            code = 0
            try:
                with urllib.request.urlopen(f"http://127.0.0.1:{port}/", timeout=0.3) as resp:
                    success = (resp.status == 200)
                    code = resp.status
            except Exception as e:
                code = 0
                success = False
            dur = time.time() - t0
            probes.append((time.time(), success, code, dur))
            time.sleep(0.1)

    t = threading.Thread(target=probe_loop)
    t.start()

    time.sleep(1.0)
    # Check pods
    res = subprocess.run(["kubectl", "get", "pods", "-n", "sandbox-0eda75", "-o", "jsonpath={.items[0].metadata.name}"], capture_output=True, text=True)
    target_pod = res.stdout.strip()
    print(f"Deleting pod {target_pod}...")
    kill_time = time.time()
    subprocess.run(["kubectl", "delete", "pod", target_pod, "-n", "sandbox-0eda75", "--now"], capture_output=True)

    time.sleep(6.0)
    stop_event.set()
    t.join()
    proc.terminate()
    proc.wait()

    print(f"Total probes: {len(probes)}")
    failures = [p for p in probes if not p[1]]
    successes_after_kill = [p for p in probes if p[0] >= kill_time and p[1]]
    print(f"Failed probes: {len(failures)}")
    if successes_after_kill:
        first_success_after_kill = successes_after_kill[0][0] - kill_time
        print(f"Time to serving after kill: {first_success_after_kill:.3f}s")
    else:
        print("No success after kill!")

if __name__ == "__main__":
    test_probing()
