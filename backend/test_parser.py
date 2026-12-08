import re

hey_sample = """
Summary:
  Total:	3.0005 secs
  Slowest:	0.0672 secs
  Fastest:	0.0009 secs
  Average:	0.0025 secs
  Requests/sec:	1992.6802

Latency distribution:
  10% in 0.0012 secs
  25% in 0.0016 secs
  50% in 0.0021 secs
  75% in 0.0028 secs
  90% in 0.0041 secs
  95% in 0.0065 secs
  99% in 0.0152 secs

Status code distribution:
  [200]	5979 responses
  [500]	12 responses

Error distribution:
  [1]	Get "http://foo": dial tcp: lookup foo: no such host
"""

def parse_hey_output(text: str):
    res = {
        "requests_per_sec": 0.0,
        "total_seconds": 0.0,
        "avg_latency_ms": 0.0,
        "p95_latency_ms": 0.0,
        "p99_latency_ms": 0.0,
        "status_codes": {},
        "total_requests": 0,
        "error_requests": 0,
        "error_rate_pct": 0.0,
        "raw_summary": text.strip()
    }
    # RPS
    m_rps = re.search(r"Requests/sec:\s+([\d\.]+)", text)
    if m_rps:
        res["requests_per_sec"] = round(float(m_rps.group(1)), 2)
    # Total
    m_tot = re.search(r"Total:\s+([\d\.]+)\s+secs", text)
    if m_tot:
        res["total_seconds"] = round(float(m_tot.group(1)), 2)
    # Average
    m_avg = re.search(r"Average:\s+([\d\.]+)\s+secs", text)
    if m_avg:
        res["avg_latency_ms"] = round(float(m_avg.group(1)) * 1000.0, 2)
    # p95
    m_p95 = re.search(r"95%\s+in\s+([\d\.]+)\s+secs", text)
    if m_p95:
        res["p95_latency_ms"] = round(float(m_p95.group(1)) * 1000.0, 2)
    # p99
    m_p99 = re.search(r"99%\s+in\s+([\d\.]+)\s+secs", text)
    if m_p99:
        res["p99_latency_ms"] = round(float(m_p99.group(1)) * 1000.0, 2)
    # Status codes
    codes = re.findall(r"\[(\d{3})\]\s+(\d+)\s+responses", text)
    total_reqs = 0
    err_reqs = 0
    for code_str, count_str in codes:
        code = int(code_str)
        count = int(count_str)
        res["status_codes"][code] = count
        total_reqs += count
        if code >= 400:
            err_reqs += count
    res["total_requests"] = total_reqs
    res["error_requests"] = err_reqs
    if total_reqs > 0:
        res["error_rate_pct"] = round((err_reqs / total_reqs) * 100.0, 2)
    return res

parsed = parse_hey_output(hey_sample)
print("Parsed hey output:", parsed)
