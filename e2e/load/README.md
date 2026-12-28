# SSE load test (k6)

`e2e/load/sse-load.js` simulates concurrent SSE subscribers (ticket exchange →
stream connect → event count / connect latency).

## Prerequisites

Standard k6 cannot stream SSE natively; build k6 with the `xk6-sse` extension:

```bash
go install go.k6.io/xk6/cmd/xk6@latest
xk6 build --with github.com/grafana/xk6-sse
```

## Run

```bash
# Server running locally with a valid access token for the load user
BASE_URL=http://localhost:3000/api/v1 \
ACCESS_TOKEN=<access-jwt> \
VUS=25 \
DURATION=30s \
./k6 run e2e/load/sse-load.js
```

Metrics: `sse_events_received`, `sse_connect_duration_ms`, plus k6 HTTP metrics.
Note: the default per-user SSE connection limit is 5 (`SSE_MAX_CONNECTIONS_PER_USER`);
raise it or use multiple access tokens when testing more than 5 streams per user.
