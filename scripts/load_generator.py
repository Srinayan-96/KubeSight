#!/usr/bin/env python3
"""Native Python Async Load Generator for KubeSight.

Generates controlled traffic bursts against Product API and Order API,
measures throughput, latency percentiles, and errors, and outputs structured results.
"""
import argparse
import asyncio
import json
import time
from typing import List, Dict, Any
import httpx


async def _worker(
    client: httpx.AsyncClient,
    product_url: str,
    order_url: str,
    end_time: float,
    latencies: List[float],
    status_counts: Dict[int, int],
    worker_id: int,
):
    req_counter = 0
    while time.time() < end_time:
        req_counter += 1
        t0 = time.perf_counter()
        try:
            # Alternate between catalog query and order creation
            if req_counter % 2 == 1:
                resp = await client.get(f"{product_url}/products")
                code = resp.status_code
            else:
                resp = await client.post(
                    f"{order_url}/orders",
                    json={
                        "product_id": 1,
                        "quantity": 1,
                        "customer_id": f"worker-{worker_id}",
                    },
                )
                code = resp.status_code
        except Exception:
            code = 500

        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        latencies.append(elapsed_ms)
        status_counts[code] = status_counts.get(code, 0) + 1
        await asyncio.sleep(0.02)


async def run_load_test(
    product_url: str = "http://localhost:8001",
    order_url: str = "http://localhost:8002",
    duration_seconds: float = 5.0,
    concurrency: int = 10,
) -> Dict[str, Any]:
    """Runs concurrent async traffic generation and computes performance metrics."""
    latencies: List[float] = []
    status_counts: Dict[int, int] = {}
    
    start_time = time.time()
    end_time = start_time + duration_seconds

    limits = httpx.Limits(max_connections=concurrency * 2, max_keepalive_connections=concurrency)
    async with httpx.AsyncClient(limits=limits, timeout=3.0) as client:
        tasks = [
            _worker(client, product_url, order_url, end_time, latencies, status_counts, i)
            for i in range(concurrency)
        ]
        await asyncio.gather(*tasks)

    actual_duration = max(0.001, time.time() - start_time)
    total_requests = len(latencies)
    rps = round(total_requests / actual_duration, 2)

    latencies.sort()
    p50 = round(latencies[int(len(latencies) * 0.50)], 2) if latencies else 0.0
    p95 = round(latencies[int(len(latencies) * 0.95)], 2) if latencies else 0.0
    p99 = round(latencies[int(len(latencies) * 0.99)], 2) if latencies else 0.0
    avg_latency = round(sum(latencies) / len(latencies), 2) if latencies else 0.0

    success_count = sum(c for code, c in status_counts.items() if 200 <= code < 400)
    error_count = total_requests - success_count
    error_rate = round((error_count / total_requests) * 100.0, 2) if total_requests else 0.0

    return {
        "duration_seconds": round(actual_duration, 2),
        "total_requests": total_requests,
        "rps": rps,
        "success_count": success_count,
        "error_count": error_count,
        "error_rate_percent": error_rate,
        "latency_p50_ms": p50,
        "latency_p95_ms": p95,
        "latency_p99_ms": p99,
        "latency_avg_ms": avg_latency,
        "status_distribution": status_counts,
    }


def main():
    parser = argparse.ArgumentParser(description="KubeSight Native Async Load Generator")
    parser.add_argument("--multiplier", type=float, default=2.0, help="Traffic multiplier")
    parser.add_argument("--duration", type=float, default=5.0, help="Duration in seconds")
    parser.add_argument("--concurrency", type=int, default=10, help="Concurrent client workers")
    parser.add_argument("--product-url", type=str, default="http://localhost:8001")
    parser.add_argument("--order-url", type=str, default="http://localhost:8002")
    parser.add_argument("--json", action="store_true", help="Output raw JSON")
    args = parser.parse_args()

    # Scale concurrency by multiplier: 1.0x -> 8 workers, 2.0x -> 16 workers, etc.
    effective_concurrency = max(2, int(args.concurrency * (args.multiplier / 2.0)))

    results = asyncio.run(
        run_load_test(
            product_url=args.product_url,
            order_url=args.order_url,
            duration_seconds=args.duration,
            concurrency=effective_concurrency,
        )
    )

    if args.json:
        print(json.dumps(results, indent=2))
    else:
        print("\n=== KUBESIGHT LOAD TEST RESULTS ===")
        print(f"Duration          : {results['duration_seconds']}s")
        print(f"Total Requests    : {results['total_requests']}")
        print(f"Throughput        : {results['rps']} RPS")
        print(f"Success / Errors  : {results['success_count']} / {results['error_count']} ({results['error_rate_percent']}% errors)")
        print(f"Latency P50 / P95 : {results['latency_p50_ms']}ms / {results['latency_p95_ms']}ms")
        print(f"Status Codes      : {results['status_distribution']}\n")


if __name__ == "__main__":
    main()

