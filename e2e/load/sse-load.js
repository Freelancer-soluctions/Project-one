/**
 * k6 load test — concurrent SSE connections.
 *
 * Requires the xk6-sse extension (`import sse from 'k6/x/sse'`):
 *   xk6 build --with github.com/grafana/xk6-sse
 *
 * Environment:
 *   BASE_URL=http://localhost:3000  API base (includes /api/v1) → default http://localhost:3000/api/v1
 *   ACCESS_TOKEN=<jwt access token>  Required: token for the load user
 *   VUS=25                           Concurrent virtual users
 *   DURATION=30s                     Scenario duration
 *
 * Run:
 *   ACCESS_TOKEN=... k6 run e2e/load/sse-load.js
 */
import http from 'k6/http';
import sse from 'k6/x/sse';
import { check } from 'k6';
import { Counter, Trend } from 'k6/metrics';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000/api/v1';
const ACCESS_TOKEN = __ENV.ACCESS_TOKEN || '';

const sseEvents = new Counter('sse_events_received');
const sseConnectDuration = new Trend('sse_connect_duration_ms');

export const options = {
  scenarios: {
    sse_streams: {
      executor: 'constant-vus',
      vus: Number(__ENV.VUS || 25),
      duration: __ENV.DURATION || '30s',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    sse_events_received: ['count>0'],
  },
};

export default function () {
  const ticketRes = http.get(`${BASE_URL}/sse/ticket`, {
    headers: { Authorization: `Bearer ${ACCESS_TOKEN}` },
  });
  const ticket = ticketRes.json('data.ticket');
  if (
    !check(ticketRes, {
      'ticket status is 200': (r) => r.status === 200,
      'ticket issued': () => Boolean(ticket),
    })
  ) {
    return;
  }

  const start = Date.now();
  const res = sse.open(
    `${BASE_URL}/sse/subscribe?ticket=${encodeURIComponent(ticket)}`,
    {},
    function (client) {
      let connected = false;
      client.on('event', function (event) {
        if (!connected) {
          connected = true;
          sseConnectDuration.add(Date.now() - start);
        }
        sseEvents.add(1);
        if (event.event === 'connected') {
          check(event, { 'connected event received': () => true });
        }
      });
      client.on('error', function () {
        // k6/xk6-sse surfaces stream errors here; let the scenario end
      });
    }
  );
  check(res, { 'subscribe status is 200': (r) => r && r.status === 200 });
}
