import { randomUUID } from 'node:crypto';
import { Redis } from 'ioredis';
import type { SseManager } from './SseManager.js';
import {
  sseDeliveryErrorsTotal,
  sseRedisPublishedTotal,
  sseRedisReceivedTotal,
} from '../metrics.js';

export type SseTarget =
  | { type: 'user'; userId: number }
  | { type: 'channel'; channel: string };

interface RedisSseMessage {
  event: string;
  target: SseTarget;
  data: unknown;
  /** Instance that published the message; used to skip self-echo. */
  origin?: string;
}

/**
 * Optional cross-instance delivery for SSE via Redis Pub/Sub.
 * Only activated when REDIS_URL is configured; otherwise the server runs
 * single-instance with the in-memory SseManager.
 */
export class SseRedisBridge {
  private readonly manager: SseManager;
  private readonly redisUrl: string;
  private pubClient: Redis | null = null;
  private subClient: Redis | null = null;
  private started = false;
  private readonly instanceId: string = randomUUID();

  constructor(manager: SseManager, redisUrl: string) {
    this.manager = manager;
    this.redisUrl = redisUrl;
  }

  async start(): Promise<void> {
    if (this.started) return;
    this.started = true;
    try {
      const redisOptions = {
        lazyConnect: true,
        maxRetriesPerRequest: 1,
        // Exponential backoff capped at 30s for reconnection attempts
        retryStrategy: (times: number) =>
          Math.min(1000 * 2 ** Math.min(times, 5), 30_000),
      };
      this.pubClient = new Redis(this.redisUrl, redisOptions);
      this.subClient = new Redis(this.redisUrl, redisOptions);
      await this.pubClient.connect();
      await this.subClient.connect();
      await this.subClient.psubscribe('sse:*');
      this.subClient.on('pmessage', (_pattern, _channel, message) => {
        this.handleMessage(message);
      });
    } catch (error) {
      sseDeliveryErrorsTotal.inc({ error_type: 'redis' });
      console.warn(
        '⚠️ SSE Redis bridge disabled:',
        error instanceof Error ? error.message : String(error)
      );
      await this.stop();
    }
  }

  publish(event: string, target: SseTarget, data: unknown): void {
    if (!this.pubClient) return;
    const message: RedisSseMessage = {
      event,
      target,
      data,
      origin: this.instanceId,
    };
    sseRedisPublishedTotal.inc({ event_type: event });
    this.pubClient
      .publish(`sse:${event}`, JSON.stringify(message))
      .catch(() => {
        sseDeliveryErrorsTotal.inc({ error_type: 'redis' });
      });
  }

  private handleMessage(message: string): void {
    let parsed: RedisSseMessage;
    try {
      parsed = JSON.parse(message) as RedisSseMessage;
    } catch {
      sseDeliveryErrorsTotal.inc({ error_type: 'redis' });
      return;
    }
    if (!parsed || typeof parsed.event !== 'string' || !parsed.target) return;
    // Self-echo: the publishing instance already delivered locally, so skip
    // its own Redis copy (otherwise every notification is delivered twice).
    if (parsed.origin && parsed.origin === this.instanceId) return;
    sseRedisReceivedTotal.inc({ event_type: parsed.event });
    if (parsed.target.type === 'user') {
      this.manager.sendToUser(parsed.target.userId, parsed.event, parsed.data);
    } else if (parsed.target.type === 'channel') {
      this.manager.sendToChannel(
        parsed.target.channel,
        parsed.event,
        parsed.data
      );
    }
  }

  async stop(): Promise<void> {
    this.started = false;
    const sub = this.subClient;
    const pub = this.pubClient;
    this.subClient = null;
    this.pubClient = null;
    try {
      await sub?.quit();
    } catch {
      // ignore close errors
    }
    try {
      await pub?.quit();
    } catch {
      // ignore close errors
    }
  }
}
