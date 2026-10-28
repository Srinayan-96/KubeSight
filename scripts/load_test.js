import http from 'k6/http';
import { check, sleep } from 'k6';

// k6 Load Test Configuration for KubeSight Experiments
export const options = {
  scenarios: {
    // Scenario 1: Baseline Traffic (1.0x multiplier)
    baseline_traffic: {
      executor: 'constant-vus',
      vus: 10,
      duration: '15s',
      tags: { scenario: 'baseline' },
    },
    // Scenario 2: Traffic Multiplier Surge (up to 3.0x multiplier)
    traffic_surge: {
      executor: 'ramping-vus',
      startTime: '15s',
      stages: [
        { duration: '5s', target: 20 },
        { duration: '10s', target: 30 },
        { duration: '5s', target: 0 },
      ],
      tags: { scenario: 'surge' },
    },
  },
  thresholds: {
    http_req_duration: ['p(95)<400'], // 95% of requests must complete below 400ms
    http_req_failed: ['rate<0.02'],   // Error rate must remain below 2%
  },
};

const PRODUCT_API_URL = __ENV.PRODUCT_API_URL || 'http://localhost:8001';
const ORDER_API_URL = __ENV.ORDER_API_URL || 'http://localhost:8002';

export default function () {
  // 1. Browse catalog (Product API)
  const listRes = http.get(`${PRODUCT_API_URL}/products`);
  check(listRes, {
    'product list status is 200': (r) => r.status === 200,
    'product list contains items': (r) => r.json().length >= 4,
  });

  // 2. Fetch specific product
  const getRes = http.get(`${PRODUCT_API_URL}/products/1`);
  check(getRes, {
    'product detail status is 200': (r) => r.status === 200,
  });

  // 3. Place order (Order API with inter-service resolution)
  const orderPayload = JSON.stringify({
    product_id: 1,
    quantity: 1,
    customer_id: `k6-user-${__VU}`,
  });

  const orderRes = http.post(`${ORDER_API_URL}/orders`, orderPayload, {
    headers: { 'Content-Type': 'application/json' },
  });
  check(orderRes, {
    'order created status is 201': (r) => r.status === 201,
  });

  sleep(0.5);
}

