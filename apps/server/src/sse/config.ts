/**
 * SSE configuration defaults. Values can be overridden with environment
 * variables (all numeric values fall back to the default when unset/invalid).
 */

const numberFromEnv = (name: string, fallback: number): number => {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

export interface SseConfig {
  /** Ticket lifetime in seconds (short-lived, issued by GET /sse/ticket). */
  ticketTtlSeconds: number;
  /** Max concurrent SSE connections per user. */
  maxConnectionsPerUser: number;
  /** Max concurrent SSE connections on this instance. */
  maxConnectionsTotal: number;
  /** KeepAlive interval in ms (`:keepalive\n\n`). */
  keepAliveIntervalMs: number;
  /** Idle timeout in ms (connections without delivered events are closed). */
  idleTimeoutMs: number;
  /** Events kept in the per-user replay buffer (Last-Event-ID reconnection). */
  ringBufferSize: number;
  /** Global cap on replay-buffer entries across all users (memory bound). */
  maxHistoryEntries: number;
  /** Max queued frames per connection while the socket is backpressured. */
  highWaterMark: number;
  /** Graceful shutdown drain timeout in ms. */
  drainTimeoutMs: number;
  /** Optional Redis URL for cross-instance delivery (disabled when empty). */
  redisUrl: string | undefined;
}

export const getSseConfig = (): SseConfig => ({
  ticketTtlSeconds: numberFromEnv('SSE_TICKET_TTL_SECONDS', 60),
  maxConnectionsPerUser: numberFromEnv('SSE_MAX_CONNECTIONS_PER_USER', 5),
  maxConnectionsTotal: numberFromEnv('SSE_MAX_CONNECTIONS_TOTAL', 1000),
  keepAliveIntervalMs: numberFromEnv('SSE_KEEPALIVE_INTERVAL_MS', 30_000),
  idleTimeoutMs: numberFromEnv('SSE_IDLE_TIMEOUT_MS', 30 * 60_000),
  ringBufferSize: numberFromEnv('SSE_RING_BUFFER_SIZE', 50),
  maxHistoryEntries: numberFromEnv('SSE_MAX_HISTORY_ENTRIES', 5000),
  highWaterMark: numberFromEnv('SSE_HIGH_WATER_MARK', 64),
  drainTimeoutMs: numberFromEnv('SSE_DRAIN_TIMEOUT_MS', 5_000),
  redisUrl: process.env['REDIS_URL'] || undefined,
});
