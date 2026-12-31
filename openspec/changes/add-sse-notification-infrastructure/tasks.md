# Tasks

> **Decision update (2026-12-28):** SSE **replaces Socket.IO completely**.
> Implementation lives under `apps/server/src/sse/` (TypeScript) and
> `apps/client/src/lib/sseClient.js` + `hooks/useNotificationStream.js`.
> Auth uses a short-lived signed **ticket** (`GET /api/v1/sse/ticket` →
> `GET /api/v1/sse/subscribe?ticket=...`) because `EventSource` cannot send
> `Authorization` headers and the `jwt` cookie is an opaque refresh token.
> Task paths/names below are annotated with the real files where they differ.

## 1. Core: SseManager + keepAlive + Config

- [x] 1.1 `SseManager` with dual maps (`byUser`, `byChannel`) — `src/sse/SseManager.ts`
- [x] 1.2 `subscribe()` registers the connection in user/channel maps
- [x] 1.3 Unsubscribe/cleanup removes the connection from all maps (`closeConnection`)
- [x] 1.4 `sendToUser(userId, event, data)`
- [x] 1.5 `sendToChannel(channel, event, data)`
- [x] 1.6 `broadcast(event, data)`
- [x] 1.7 SSE wire format helper (`formatSseFrame`: `id:`, `event:`, JSON `data:`)
- [x] 1.8 Monotonic event IDs for `Last-Event-ID`
- [x] 1.9 Replay ring buffer for reconnection (`Last-Event-ID`, per-user buffer, configurable size)
- [x] 1.10 Connection limits (per user / per instance) — `canConnect()` + HTTP 503
- [x] 1.11 Idle timeout closes connections
- [x] 1.12 KeepAlive heartbeat (`:keepalive\n\n`, `startKeepAlive`/`stopKeepAlive`)
- [x] 1.13 Graceful shutdown (`shutdownSse` / `SseManager.shutdown`)
- [x] 1.14 Config module (`src/sse/config.ts`, env overrides)
- [x] 1.15 Barrel exports (`src/sse/index.ts`)
- [x] 1.16 Stream error handler (`res.on('error')` cleanup + metric)
- [x] 1.17 Backpressure queue with high-water mark
- [x] 1.18 Overflow closes the connection with an `overflow` event
- [x] 1.19 Global ring-buffer memory limit (`SSE_MAX_HISTORY_ENTRIES`, default 5000; evicts oldest entries across users)
- [x] 1.20 Heartbeats do not reset the idle timer (only delivered events do)

## 2. Auth + Routes + Channels

- [x] 2.1 Auth via short-lived signed ticket (`src/sse/auth.ts`, HS256, audience `mi-sse`, purpose `sse`) — replaces cookie-only design
- [x] 2.2 Invalid/missing/expired ticket → 401/JSON (or 401 on ticket endpoint without access JWT)
- [x] 2.3 Channel validation (`user:<id>`, `event:<id>`, `global`) — `src/sse/channels.ts`
- [x] 2.4 Channel authorization (user channel only for its owner)
- [x] 2.5 400 for malformed channels; 403 Forbidden for unauthorized channels (`user:<other>`) with descriptive error
- [x] 2.6 Default subscription (`user:<userId>`, `global`) when none requested
- [x] 2.7 `GET /api/v1/sse/subscribe` sets SSE headers (`text/event-stream`, `no-cache`, `X-Accel-Buffering: no`) — `src/sse/routes.ts` mounted in `routes/v1/index.ts`
- [x] 2.8 Initial `connected` event on subscription **without `id:`** (so EventSource keeps Last-Event-ID for replay)
- [x] 2.9 Mounted SSE route in Express v1 router
- [x] 2.10 Ticket TTL env var (`SSE_TICKET_TTL_SECONDS`, default 60s)
- [x] 2.11 CORS credentials already enabled in Express/axios; SSE works over same API base

## 3. Bus Bridge

- [x] 3.1 `BUS_EVENTS` constants in `src/common/notificationBus.ts` (moved from `socket/notificationBus.ts`; already existed for mentions)
- [x] 3.2 `src/sse/busBridge.ts` subscribes to `notificationBus` events
- [x] 3.3 Event-to-target mapping (`mention:created` → mentioned user, `mention:read` → acting user)
- [x] 3.4 Forward to `SseManager.sendToUser` (and channels where applicable)
- [x] 3.5 Delivery/Redis errors logged and counted without crashing
- [x] 3.6 Registered in bootstrap via `initializeSseBridges()` (`src/bin/index.ts`)

## 4. Redis Bridge

- [x] 4.1 `ioredis` dependency already present in `apps/server/package.json`
- [x] 4.2 `src/sse/redisBridge.ts` with separate pub/sub `Redis` clients
- [x] 4.3 Publish local events to `sse:<event>` channels
- [x] 4.4 Pattern subscribe `sse:*` and deliver to local SseManager
- [x] 4.5 Loop prevention: Redis deliveries bypass the bus; published messages carry `origin` instance id and the publisher skips its own echo; busBridge also ignores `_origin === 'redis'`
- [x] 4.6 Explicit exponential-backoff reconnection config for the Redis clients (`retryStrategy` capped at 30s)
- [x] 4.7 Graceful shutdown (`stop()` quits both clients)
- [x] 4.8 Integrated in `initializeSseBridges()` when `REDIS_URL` is defined

## 5. Client: React Hook + SSE Client

- [x] 5.1 `apps/client/src/lib/sseClient.js` — EventSource wrapper, ticket fetch via `axiosPrivate`
- [x] 5.2 Connection states: `connecting`, `open`, `closed`, `error`
- [x] 5.3 Typed event listeners via `addEventListener`
- [x] 5.4 Reconnection: fresh ticket per reconnect (EventSource compatible with short-lived tickets)
- [x] 5.5 Repeated failures surfaced to caller after 3 consecutive errors
- [x] 5.6 `apps/client/src/hooks/useNotificationStream.js` wrapping the shared client
- [x] 5.7 Hook returns `{ status, isConnected, isError, subscribe, refresh }` (refcounted shared connection, optional channels)
- [x] 5.8 Mount/unmount lifecycle via refcounted `retain()`/`release()`
- [x] 5.9 Failure detection: 3+ consecutive errors stop reconnecting and surface permanent error
- [x] 5.10 Explicit 401/403 vs network-error distinction (auth failure stops without auto-retry; network errors retry up to 3)

## 6. Nginx Configuration

- [x] 6.1 SSE requirements applied in `apps/server/nginx.conf` (`proxy_buffering off`, `proxy_cache off`, HTTP/1.1, long `proxy_read_timeout`)
- [x] 6.2 Architecture docs + Nginx template in `docs/architecture/sse-notification-guide.md`
- [x] 6.3 Replaced `/socket.io/` block with `/api/v1/sse/` location

## 7. Tests

- [x] 7.1 `SseManager` unit tests (subscribe, delivery, channels, broadcast, cleanup)
- [x] 7.2 Connection limits unit tests
- [x] 7.3 Idle timeout unit tests (graceful shutdown covered in manager tests/integration)
- [x] 7.4 Ring buffer/replay unit test (`Last-Event-ID`)
- [x] 7.5 `channels.ts` unit tests
- [x] 7.6 Auth ticket unit tests (valid, missing, malformed, wrong audience/purpose, expired)
- [x] 7.7 Channel authorization unit tests (cross-user rejection)
- [x] 7.8 Integration test `tests/integration/sse/sse-routes.integration.test.ts` (ticket + streaming + bus event)
- [x] 7.9 `busBridge` unit tests (forwarding, `_origin` loop prevention, error logging/continue, dispose)
- [x] 7.10 `redisBridge` unit tests (`sse-redisbridge.unit.test.ts`: connect/backoff, publish, message delivery, stop, failure)
- [x] 7.11 KeepAlive unit test
- [x] 7.12 k6 load test script `e2e/load/sse-load.js` (+ `e2e/load/README.md`, requires `xk6-sse`)

## 8. Documentation

- [x] 8.1 OpenAPI JSDoc on `/api/v1/sse/ticket` and `/api/v1/sse/subscribe`
- [x] 8.2 SSE architecture overview in `docs/architecture/sse-notification-guide.md` (legacy WebSocket guide marked deprecated)

## 9. Monitoring

- [x] 9.1 Prometheus gauge `sse_active_connections`
- [x] 9.2 Prometheus counter `sse_events_delivered_total` (label `event_type`)
- [x] 9.3 Prometheus counter `sse_delivery_errors_total` (label `error_type`)
- [x] 9.4 Additional counters (`sse_connections_total`, `sse_reconnections_total`) and Grafana dashboard updated

## 10. Socket.IO Replacement + Mentions Migration (done 2026-12-28)

- [x] 10.1 Remove Socket.IO server runtime (`apps/server/src/socket/`) and bootstrap (`bin/index.ts`)
- [x] 10.2 Remove `socket.io`, `socket.io-client`, `@socket.io/redis-adapter` dependencies (server + client) and update lockfile
- [x] 10.3 Move `notificationBus` to `apps/server/src/common/notificationBus.ts`
- [x] 10.4 Move Prometheus metrics to `apps/server/src/metrics.ts` (SSE + HTTP)
- [x] 10.5 Add HTTP mention endpoints: `GET /api/v1/notes/mentions/backlog` and `PATCH /api/v1/notes/mentions/read`
- [x] 10.6 `busBridge` forwards `mention:created` → `mention:new` and `MentionRead` → `mention:read`
- [x] 10.7 Replace client `useSocket`, `socketService`, `useMentionNotifications`, `MentionCountProvider`, `Notes` and `NotesCard` socket usage with SSE hook + HTTP mutation
- [x] 10.8 Update `SettingsWsStatus` to notification stream status and EN/ES copy
- [x] 10.9 Update/remove affected tests (client hooks/components, notes mentions service)
