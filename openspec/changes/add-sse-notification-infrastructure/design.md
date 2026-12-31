> **Implementation decisions (2026-12-28)** — see
> `docs/architecture/sse-notification-guide.md`:
>
> - SSE replaces Socket.IO **completely** (mentions migrated; `src/socket/` removed; socket.io deps dropped).
> - Auth uses a short-lived signed **ticket** (`GET /api/v1/sse/ticket` with the existing access JWT → `GET /api/v1/sse/subscribe?ticket=...`) instead of cookie-based auth, because `EventSource` cannot send headers and the `jwt` cookie is an opaque refresh token.
> - Code lives under `apps/server/src/sse/` (TypeScript); `notificationBus` moved to `src/common/notificationBus.ts`; metrics to `src/metrics.ts` (`sse_active_connections`, `sse_events_delivered_total`, `sse_delivery_errors_total`).
> - Redis (`REDIS_URL`) is optional; BullMQ/reminders will require it.
> - Client: `src/lib/sseClient.js` + `hooks/useNotificationStream.js`; mentions backlog/read moved to HTTP endpoints in notes.

## Context

The ERP system previously delivered real-time notifications via Socket.IO, which is a full-duplex WebSocket protocol. Socket.IO added unnecessary overhead for one-way server-to-client notification delivery (mentions, order confirmations, status changes, alerts), and this change replaces it completely with SSE.

Server-side, `notificationBus.js` acts as a local EventEmitter — services emit events, and listeners deliver them to connected clients. Alone it does not handle multiple server instances; cross-instance delivery is added via optional Redis Pub/Sub.

The frontend uses `sseClient.js` + `useNotificationStream`; the legacy `useSocket` hook was removed.

**Constraints:**

- SSE replaces Socket.IO completely (no WebSocket layer remains)
- Must support horizontal scaling (multiple server instances)
- Auth via short-lived ticket exchanged from the existing access JWT (`EventSource` cannot send headers)
- Must use existing `notificationBus.js` as the event source

## Goals / Non-Goals

**Goals:**

- Implement `SseManager` — in-memory connection registry with Map-based topology
- Define SSE wire format with standard event/data/id framing plus keepalive
- Cross-instance delivery via Redis Pub/Sub using `ioredis`
- Full connection lifecycle management (open → heartbeat → reconnect → close)
- Channel naming convention: `user:<id>`, `event:<id>`, `global`
- Bridge `notificationBus.js` events into SSE delivery pipeline
- Authenticate SSE connections via short-lived signed ticket
- Provide Nginx configuration template for SSE support
- Implement graceful shutdown (stop accepting, drain connections with timeout, unsubscribe Redis)
- Remove Socket.IO runtime, deps, client hooks and nginx WebSocket config

**Non-Goals:**

- No interactive client→server messaging over SSE
- No changes to existing `notificationBus.js` beyond adding `BUS_EVENTS` constants and moving it to `src/common/`
- No persistent message store or history (backlog limited to reconnection window)
- No client-side reconnection logic beyond native `EventSource` behavior
- No message prioritization or QoS guarantees
- No SSR or server-side rendering support for the `useNotificationStream` hook
- No entity-level access control for `event:<id>` channels (trust boundary, see below)

## Decisions

### 1. SseManager Connection Registry Design

**Decision:** Dual-Map topology: `Map<userId, Set<Response>>` for user-routed delivery, `Map<channel, Set<Response>>` for channel-routed broadcast.

**Rationale:**

- User-scoped Map enables O(1) lookup when delivering notifications tied to a specific user (the most common case: "order X for user Y is confirmed")
- Channel-scoped Map enables efficient fan-out for broadcast channels like `global` or `event:<id>` where multiple users listen to the same topic
- Using `Set<Response>` prevents duplicate registrations of the same connection
- When a connection closes, it must be removed from both maps — the `Response` object itself carries a `userId` and set of subscribed `channels` for efficient cleanup

**Alternatives considered:**

- Single Map with channel-only indexing: Rejected because user-targeted delivery would require iterating all channels to find matching user connections
- WeakRef-based auto-cleanup: Rejected due to non-deterministic GC timing; explicit cleanup on `close` is more reliable

#### Backpressure & Flow Control

`res.write()` returns `false` when the internal stream buffer is full (client consuming slowly). Without handling this, Node.js buffers data unboundedly in kernel memory, leading to OOM under sustained load.

**Design:**

- Per-connection send queue with configurable high-water mark (default: 1000 queued events)
- When `res.write()` returns `false`, the event is enqueued; subsequent events are enqueued until the high-water mark is reached
- When high-water mark exceeded → close connection with `event: overflow` → client `onerror` fires → reconnect via `Last-Event-ID` (if within ring buffer window)
- Metric: `sse_connections_overflowed_total` (counter)

#### Stream Error Handling

When a client disconnects mid-write, `res.write()` throws `EPIPE` or `ERR_STREAM_DESTROYED`. A single failed write inside a multi-user delivery loop can crash the entire fan-out.

**Design:**

- Register `res.on('error', ...)` handler at subscription time
- In `sendToUser` / `sendToChannel` write loop: wrap `res.write()` in try-catch
- On error: remove `Response` from both Maps (`userId` and `channel`), increment `sse_delivery_errors_total`
- Error handler and write-loop catch share the same cleanup path to prevent duplicate removal

### 2. SSE Wire Format

**Decision:** Standard `text/event-stream` format with `event:`, `data:`, `id:` fields plus `:keepalive` heartbeat.

```
event: notification
id: 42
data: {"type":"order_confirmed","payload":{"orderId":"ORD-123","status":"confirmed"}}

:keepalive

```

- **event:** names the notification type for client-side `EventSource` `addEventListener` routing
- **data:** JSON payload — exactly one `data:` line per event (no multi-line), `\n\n` terminates
- **id:** Monotonic counter per-connection for `Last-Event-ID` reconnection support
- **`:keepalive`** : Comment-only line sent every 30s to prevent proxy/NAT timeouts; ignored by browser `EventSource` per spec

### 3. Redis Pub/Sub Cross-Instance Architecture

**Decision:** Use `ioredis` (already in the project dependency orbit) for Redis Pub/Sub with a dedicated `sse:` channel prefix.

**Architecture:**

- Each server instance creates two Redis connections: one for Pub/Sub (subscribe), one for publishing
- On receiving a `notificationBus` event, the local SseManager delivers it immediately to local connections AND publishes it to Redis channel `sse:<eventType>`
- Other instances receive the message via their subscribed Redis channel and deliver to their local connections via SseManager
- Redis subscription uses pattern-based subscription `sse:*` for flexibility

```
Instance A                   Redis                       Instance B
    |                          |                             |
    |-- publish sse:order ---->|                             |
    |                          |-- broadcast to all sse:* ---|
    |                          |   subscribers               |-- deliver to local connections
    |                          |                             |
```

**Rationale:** Redis Pub/Sub is lightweight, fire-and-forget, and requires no message persistence. SSE is inherently ephemeral — if a message arrives for an instance with no interested connections, it's safely ignored.

#### Message Flow (Critical — Infinite Loop Prevention)

```
Redis message → redisBridge.onMessage()
                    ↓
              SseManager.deliverToUser() / deliverToChannel()
                    ✕ Does NOT call busBridge
                    ✕ Does NOT emit to notificationBus
```

- Cross-instance Redis messages carry an `origin` instance id; the publishing instance ignores its own Redis echo (it already delivered locally once)
- Redis deliveries go straight to `SseManager` and never back to `notificationBus`
- `busBridge` defensively ignores bus payloads flagged `_origin: 'redis'`
- This prevents: Instance A publishes → Instance B receives → busBridge catches → re-publishes → infinite loop

### 4. Connection Lifecycle

```
[Open] → [Authenticate] → [Subscribe] → [Heartbeat] → [Close]
                        ↕                            ↕
                  [Authorization]           [Reconnection via Last-Event-ID]
```

- **Open:** Client opens `EventSource` to `/api/v1/sse/subscribe?channels=user:42,global`
- **Authenticate:** `GET /sse/ticket` validates access JWT; `GET /sse/subscribe?ticket=...` validates short-lived SSE ticket (`aud: mi-sse`, `purpose: sse`); 401 if invalid
- **Subscribe:** SseManager registers `Response` in both `userId` and `channel` maps; sends initial `connected` event without `id:` (so `Last-Event-ID` is not overwritten to 0)
- **Heartbeat:** Every 30s, `:keepalive\n\n` is written to each connection's response stream. Keepalive does NOT reset the idle timer — only application-level events reset it.
- **Reconnection:** On disconnect, browser `EventSource` automatically retries with `Last-Event-ID` header; server reads it and replays buffered events from an in-memory ring buffer (last 50 events per connection)
- **Close:** Client calls `eventSource.close()`, or TCP connection drops; SseManager removes from all maps

#### Memory Budget: Ring Buffer

- Per-user ring buffer: last `SSE_RING_BUFFER_SIZE` events (default 50)
- Global entry cap: `SSE_MAX_HISTORY_ENTRIES` env var (default 5000 entries)
- When global entry cap exceeded → oldest entries evicted globally across ALL users
- Implementation tracks entries, not bytes; metrics expose `sse_active_connections`, `sse_events_delivered_total`, `sse_delivery_errors_total`

### 5. Channel Naming Convention

| Channel Pattern | Example           | Purpose                                        |
| --------------- | ----------------- | ---------------------------------------------- |
| `user:<id>`     | `user:42`         | Notifications addressed to a single user       |
| `event:<id>`    | `event:order-123` | Notifications about a specific entity/resource |
| `global`        | `global`          | Broadcast to all connected clients             |

**Authorization rules:**

- `user:<id>`: Only the authenticated user whose ID matches `<id>` may subscribe. Unauthorized attempt → full connection rejection with HTTP 403
- `event:<id>`: Any authenticated user may subscribe (entity-level visibility)
- `global`: Any authenticated user may subscribe (system-wide broadcast)

**Trust Boundary:** `event:<id>` subscriptions grant access to ALL notifications for that entity ID, regardless of user permissions. Entity-level authorization is deferred. If a user can guess a valid `event:<id>`, they will receive all notifications for that entity.

### 6. Integration with notificationBus.js

**Decision:** Create `busBridge.js` as an intermediary module that subscribes to `notificationBus` events and forwards them to `SseManager`.

**Flow:**

```
Service → notificationBus.emit('order.confirmed', payload)
              ↓
        busBridge.js (listens)
              ↓
        SseManager.deliverToUser(userId, event, payload)
        SseManager.deliverToChannel(channel, event, payload)
              ↓
        redisBridge.js (cross-instance delivery)
```

- `busBridge.js` imports `BUS_EVENTS` constants from `notificationBus.js`
- For each event: determines target user(s) and channel(s), then calls SseManager
- `BUS_EVENTS` constant addition to `notificationBus.js` is the **only** modification to existing files
- Redis deliveries bypass `busBridge` and go directly to `SseManager`; publishing instances skip their own echo by `origin` instance id
- busBridge defensively ignores payloads with `_origin: 'redis'`
- busBridge MUST NOT emit back to notificationBus when forwarding events to SseManager; delivery errors are logged and do not propagate to bus emitters

#### Listener Cleanup (Hot-Reload Safety)

- On `SseManager.destroy()` or hot-reload: MUST remove all busBridge listeners before re-registering
- Call `notificationBus.removeAllListeners('sse:*')` or track listener references explicitly
- Without cleanup, each hot-reload accumulates duplicate listeners → duplicate delivery + memory leak

### 7. Auth Flow: Short-lived Ticket

**Decision (implemented):** SSE auth uses a short-lived signed ticket because `EventSource` cannot send `Authorization` headers and the existing `jwt` cookie is an opaque refresh token, not the access JWT.

**Flow:**

1. Client calls `GET /api/v1/sse/ticket` with `Authorization: Bearer <accessToken>` (`verifyToken`); server returns `{ ticket, expiresInSeconds }`.
2. Client opens `new EventSource('/api/v1/sse/subscribe?ticket=<ticket>&channels=user:<id>,global')`.
3. Server verifies the ticket (`HS256`, `iss: mi-api`, `aud: mi-sse`, `purpose: 'sse'`, TTL 60s), validates channels (`user:<id>` only for the ticket owner; malformed → 400, unauthorized → 403), enforces connection limits (503), and subscribes the stream.
4. Invalid/expired ticket → 401; client hook stops reconnecting.

**Trade-off:** the ticket appears in the query string and may be logged by reverse proxies; its 60s TTL limits exposure and the guide recommends proxy-level redaction of the `ticket` query parameter.

**Reconnection:** the initial `connected` frame has no `id:` field (so EventSource keeps its `Last-Event-ID`); reconnect replays buffered events with a higher id from the per-user ring buffer.

### 8. Nginx Configuration

SSE requires specific Nginx directives to prevent buffering and connection termination:

```nginx
location /api/v1/sse/ {
    proxy_pass http://backend;
    proxy_http_version 1.1;                         # Required for chunked transfer encoding
    proxy_set_header Connection '';                  # HTTP/1.1 keepalive to upstream
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_buffering off;                             # Disable response buffering
    proxy_cache off;                                 # Never cache SSE responses
    proxy_read_timeout 65s;                          # Matches keepAliveTimeout (60s + buffer)

    # SSE-specific
    proxy_set_header X-Accel-Buffering no;
}
```

**Note:** `proxy_read_timeout` is set to 65s (slightly above the 60s `keepAliveTimeout` in `index.js`). The keepalive heartbeat at 30s ensures the connection stays active well within this window.

### 9. Graceful Shutdown

**Sequence:**

1. Process receives `SIGTERM` / `SIGINT`
2. Set health check to unhealthy (load balancer stops routing new traffic)
3. Send `event: shutdown` to all connected SSE clients (so client hook can show "server going down for maintenance")
4. Drain SSE connections: stop accepting new connections and wait up to `SSE_DRAIN_TIMEOUT_MS` (default 5000ms) — resolved early when all clients disconnect — then forcibly close remaining connections
5. Unsubscribe from Redis Pub/Sub
6. Remove all `notificationBus` listeners
7. Close all SSE response streams
8. Exit process

## Risks & Trade-offs

| Risk                                                 | Mitigation                                                            |
| ---------------------------------------------------- | --------------------------------------------------------------------- |
| Redis Pub/Sub message loss on network split          | Acceptable: SSE is ephemeral; reconnect replays from the ring buffer  |
| Memory exhaustion from ring buffers                  | Global `SSE_MAX_HISTORY_ENTRIES` cap; oldest evicted                  |
| Stream write errors crash delivery loop              | Per-connection error handler + try-catch in write loop                |
| Slow consumer memory pressure                        | Backpressure queue with high-water mark; overflow → disconnect        |
| EventSource 401 ambiguity (onerror vs network error) | Client hook: 3+ consecutive errors → assume permanent, stop reconnect |
| Hot-reload listener leak                             | Explicit removeAllListeners on SseManager.destroy()                   |
| Nginx buffering kills SSE streaming                  | Explicit `proxy_buffering off; proxy_http_version 1.1;`               |

## Migration Plan (completed)

1. Implemented SseManager core + ticket auth/routes (local delivery)
2. Implemented busBridge — notificationBus events delivered over SSE
3. Implemented optional redisBridge — cross-instance delivery when `REDIS_URL` is set (self-echo skipped by origin id)
4. Implemented client `sseClient.js` + `useNotificationStream`
5. Removed Socket.IO completely and migrated mentions to SSE + HTTP (`GET /notes/mentions/backlog`, `PATCH /notes/mentions/read`)
6. Monitoring: connection/event/error metrics exposed via `src/metrics.ts`

## Rollback Strategy

- **Per-task rollback:** each artifact is isolated and can be reverted independently
- **Redis optional:** leaving `REDIS_URL` empty runs single-instance with in-memory SseManager only
- **Full rollback:** revert the SSE replacement change and restore the previous Socket.IO implementation from git history (no runtime feature flag exists)

## Open Questions (Deferred)

| Question                                                               | Resolution                                                                                   |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Should `event:<id>` support wildcard patterns (e.g., `event:order-*`)? | Post-MVP                                                                                     |
| Should SSE have its own rate limiter separate from API rate limits?    | Post-MVP; initial impl reuses existing rate limiter                                          |
| Should we implement a dedicated SSE test page in development mode?     | Post-MVP                                                                                     |
| What is the exact SSE auth mechanism in production?                    | Resolved: short-lived signed ticket (`SSE_TICKET_TTL_SECONDS`, default 60s); no cookie auth. |
