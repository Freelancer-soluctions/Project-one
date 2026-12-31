# SSE Notification Guide (Server → Client)

> Server-Sent Events replaced Socket.IO completely (2026-12-28).
> Legacy Socket.IO levels/docs in `websocket-implementation-guide.md` are kept
> for historical reference only.

## Architecture overview

```text
Service (notes, events, …)
   │ bus.emit(BUS_EVENTS.X, payload)
   ▼
notificationBus (src/common/notificationBus.ts — EventEmitter singleton)
   │
   ▼
busBridge (src/sse/busBridge.ts)  ──► optional Redis Pub/Sub (SseRedisBridge) for multi-instance
   │
   ▼
SseManager (src/sse/SseManager.ts)
   │ user:<id> / channel maps + ring buffer + backpressure
   ▼
HTTP GET /api/v1/sse/subscribe (text/event-stream)
   │
   ▼
Client: src/lib/sseClient.js ─► hooks/useNotificationStream.js
```

## Authentication (ticket flow)

`EventSource` cannot send an `Authorization` header and the `jwt` cookie is an
opaque refresh token, so SSE uses a short-lived signed ticket:

1. `GET /api/v1/sse/ticket` with the normal `Authorization: Bearer <accessToken>`
   (protected by `verifyToken`) → `{ success, data: { ticket, expiresInSeconds } }`.
   Ticket is a HS256 JWT (`iss: mi-api`, `aud: mi-sse`, `purpose: sse`, TTL
   `SSE_TICKET_TTL_SECONDS`, default 60 s, secret `SECRETKEY`).
2. `GET /api/v1/sse/subscribe?ticket=<ticket>&channels=user:7,global` opens the
   stream. Invalid/expired ticket → 401; malformed channel → 400; channel not
   authorized for the ticket owner (e.g. another `user:<id>`) → 403. The ticket
   travels in the query string (EventSource cannot set headers), so it can
   appear in reverse-proxy access logs; its 60s TTL limits exposure — consider
   redacting the `ticket` query param at the proxy in production.
   connection limit reached → 503.

Channels: `user:<id>` (only the matching user), `event:<id>` (any authenticated
user), `global` (any authenticated user). Default when omitted: `user:<userId>`, `global`.

## Wire events

Every frame: `id: <n>\nevent: <name>\ndata: <json>\n\n`.

| Event            | Payload                                                                                          |
| ---------------- | ------------------------------------------------------------------------------------------------ |
| `connected`      | `{ connectionId, channels }` (id `0`, sent on subscribe)                                         |
| `mention:new`    | `{ type: 'mention:new', payload: { noteId, noteTitle, mentionedByUserId, excerpt, timestamp } }` |
| `mention:read`   | `{ mentionIds?: number[] }` (undefined = all read)                                               |
| `shutdown`       | `{ reason: 'server_shutdown' }` (graceful shutdown)                                              |
| `overflow`       | `{ closed: true, reason: 'backpressure' }`                                                       |
| `idle_timeout`   | `{ closed: true }`                                                                               |
| `event:reminder` | reserved for `add-event-reminders` (BullMQ → notificationBus → SSE)                              |

`Last-Event-ID` (header or `lastEventId` query) replays missed events from the
per-user ring buffer. `:keepalive\n\n` is written every
`SSE_KEEPALIVE_INTERVAL_MS` without resetting the idle timer.

## Mentions migration (HTTP + SSE)

Socket.IO client→server messages were replaced with REST endpoints:

- `GET /api/v1/notes/mentions/backlog` — unread mentions backlog (reconnect recovery).
- `PATCH /api/v1/notes/mentions/read` with `{ mentionIds?: number[] }` — marks
  mentions read and emits `BUS_EVENTS.MENTION_READ` so all user tabs receive the
  SSE `mention:read` event and refresh caches.

## Configuration

| Env var                        | Default | Purpose                                   |
| ------------------------------ | ------- | ----------------------------------------- |
| `SSE_TICKET_TTL_SECONDS`       | 60      | Ticket lifetime                           |
| `SSE_MAX_CONNECTIONS_PER_USER` | 5       | Max streams per user                      |
| `SSE_MAX_CONNECTIONS_TOTAL`    | 1000    | Max streams per instance                  |
| `SSE_KEEPALIVE_INTERVAL_MS`    | 30000   | Heartbeat interval                        |
| `SSE_IDLE_TIMEOUT_MS`          | 1800000 | Idle timeout (closed with `idle_timeout`) |
| `SSE_RING_BUFFER_SIZE`         | 50      | Replay events kept per user               |
| `SSE_MAX_HISTORY_ENTRIES`      | 5000    | Global replay-buffer cap (memory bound)   |
| `SSE_HIGH_WATER_MARK`          | 64      | Queued frames before `overflow` close     |
| `REDIS_URL`                    | (empty) | Enables `SseRedisBridge` cross-instance   |

## Nginx template

```nginx
location /api/v1/sse/ {
    proxy_pass http://api_servers;
    proxy_http_version 1.1;
    proxy_set_header Connection "";
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;

    proxy_buffering off;
    proxy_cache off;
    proxy_read_timeout 86400s;
    proxy_send_timeout 86400s;
}
```

The server also sends `X-Accel-Buffering: no` on the stream response.

## Metrics

Prometheus (exposed at `GET /metrics`):

- `sse_active_connections` (gauge)
- `sse_connections_total` (counter)
- `sse_events_delivered_total{event_type}` (counter)
- `sse_delivery_errors_total{error_type}` (counter: auth, validation, limit, write, stream, overflow, redis)
- `sse_reconnections_total` (counter, `Last-Event-ID` replays)

`deploy/observability/grafana-dashboard.json` uses `sse_active_connections`.
