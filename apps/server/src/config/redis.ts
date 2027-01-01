import { Redis } from 'ioredis';

/**
 * Returns REDIS_URL when configured; empty/unset disables Redis-backed
 * features (SSE Redis bridge, reminders scheduler).
 */
export const getRedisUrl = (): string | undefined =>
  process.env['REDIS_URL'] || undefined;

/**
 * Creates an ioredis connection suitable for BullMQ (requires
 * `maxRetriesPerRequest: null` for blocking commands).
 *
 * @param url - Redis connection URL (defaults to REDIS_URL).
 * @returns Connected/lazy Redis client or null when no URL is configured.
 */
export const createRedisConnection = (
  url: string | undefined = getRedisUrl()
): Redis | null => {
  if (!url) return null;
  return new Redis(url, {
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
    retryStrategy: (times: number) =>
      Math.min(1000 * 2 ** Math.min(times, 5), 30_000),
  });
};
