import subprocess
import time
import urllib.request
import socket

def test():
    # Pick a free port
    s = socket.socket()
    s.bind(('', 0))
    port = s.getsockname()[1]
    s.close()

    proc = subprocess.Popen(["kubectl", "port-forward", "svc/hardened-service", f"{port}:80", "-n", "sandbox-0eda75"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1.0)
    try:
        req = urllib.request.urlopen(f"http://127.0.0.1:{port}/", timeout=2)
        print(f"Success! Status: {req.status}")
    except Exception as e:
        print(f"Error: {e}")
    finally:
        proc.terminate()
        proc.wait()

if __name__ == "__main__":
    test()
