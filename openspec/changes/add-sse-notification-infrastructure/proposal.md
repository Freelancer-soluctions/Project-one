## Why

The ERP system needs a lightweight, scalable notification delivery mechanism for non-interactive updates (order confirmations, status changes, alerts). Socket.IO was previously used for mentions; this change **replaces Socket.IO entirely** with SSE for one-way server-to-client notifications — simpler protocol, native browser reconnection, lower overhead, and no WebSocket upgrade cost. Interactive messaging is out of scope; no WebSocket layer remains.

## What Changes

- Add `/api/v1/sse/subscribe` endpoint to establish SSE connections
- Implement `SseManager` — an in-memory connection registry managing Map<userId, Set<Response>> and Map<channel, Set<Response>>
- Create `busBridge.js` to subscribe `notificationBus` events and forward them to SseManager
- Create `redisBridge.js` for cross-instance SSE delivery via Redis Pub/Sub (requires `ioredis`)
- Add SSE auth via short-lived signed ticket: `GET /api/v1/sse/ticket` (verifyToken access JWT) → `GET /api/v1/sse/subscribe?ticket=...&channels=...` (JWT HS256, `iss: mi-api`, `aud: mi-sse`, `purpose: sse`, TTL 60s)
- Implement channel validation and authorization rules
- Add keepAlive heartbeat (`:keepalive\n\n` every 30s)
- Create React `useNotificationStream` hook using `EventSource` with a fresh ticket per connection (refcounted `sseClient.js`)
- Add `Last-Event-ID` counter for reconnection backlog delivery
- Add Prometheus metrics for SSE connections, events, errors
- Add Nginx config template: `proxy_buffering off; proxy_read_timeout 24h;`
- Add `ioredis` for optional cross-instance Redis Pub/Sub (self-echo skipped by instance origin id); BullMQ/UI deps added by reminders change
- **Socket.IO removed completely** (server `src/socket/`, deps, client hooks/service, nginx WS config); mention parity moved to SSE + HTTP (`GET /notes/mentions/backlog`, `PATCH /notes/mentions/read`)

## Capabilities

### New Capabilities

- `sse-server-core`: SseManager connection registry, keepAlive heartbeat, connection limits, idle timeout, graceful shutdown, and config
- `sse-auth`: ticket-based SSE authentication (`/sse/ticket` access JWT → `/sse/subscribe?ticket=...` short-lived signed ticket)
- `sse-channels`: Channel subscription model with validation and authorization rules
- `sse-bus-bridge`: notificationBus EventEmitter bridge — subscribes to bus events and forwards to SseManager
- `sse-redis-pubsub`: Cross-instance SSE delivery via Redis Pub/Sub using `ioredis`
- `sse-client-hook`: React `useNotificationStream` hook using native EventSource API
- `sse-monitoring`: Prometheus metrics (active connections, events delivered, errors)

### Modified Capabilities

<!-- No existing specs are modified — SSE is entirely additive, no spec-level behavior changes -->

## Impact

- **New server files**: `src/sse/` directory with 8 modules (~200 lines for SseManager, plus auth, routes, channels, bridges, keepAlive, config)
- **New client file**: `apps/client/src/hooks/useNotificationStream.js`
- **notificationBus.js**: Gets new `BUS_EVENTS` constants but no structural changes
- **Dependencies**: `ioredis` (new); Socket.IO deps removed
- **Nginx**: New config template required for SSE support
- **package.json**: All new files under `src/sse/` will be in server workspace
