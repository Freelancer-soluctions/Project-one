import type { Response } from 'express';
import { getSseConfig, type SseConfig } from './config.js';
import {
  sseActiveConnections,
  sseConnectionsTotal,
  sseConnectionsOpenedTotal,
  sseConnectionsClosedTotal,
  sseConnectionsPerUser,
  sseEventsDeliveredTotal,
  sseDeliveryErrorsTotal,
  sseReconnectionsTotal,
} from '../metrics.js';

interface SseConnection {
  id: string;
  userId: number;
  channels: Set<string>;
  res: Response;
  lastEventId: number;
  idleTimer?: NodeJS.Timeout;
  backpressured: boolean;
  queue: string[];
  connected: boolean;
  cleanup: () => void;
}

interface HistoryEntry {
  id: number;
  event: string;
  data: unknown;
}

export interface SubscribeOptions {
  res: Response;
  userId: number;
  channels: string[];
  lastEventId?: number;
}

export interface SseStats {
  connections: number;
  users: number;
  channels: number;
}

const JSON_SAFE = (data: unknown): string => {
  try {
    return JSON.stringify(data ?? null);
  } catch {
    return 'null';
  }
};

/**
 * Formats an SSE frame: `id`, `event` and JSON `data` lines + blank line.
 */
export const formatSseFrame = ({
  id,
  event,
  data,
}: {
  id?: number;
  event: string;
  data: unknown;
}): string => {
  const idLine = id === undefined ? '' : `id: ${id}\n`;
  return `${idLine}event: ${event}\ndata: ${JSON_SAFE(data)}\n\n`;
};

/**
 * In-memory registry of SSE connections with:
 * - dual maps (user → connections, channel → connections)
 * - per-user replay ring buffer for `Last-Event-ID`
 * - connection limits (per user / total)
 * - keepAlive heartbeat + idle timeout
 * - basic backpressure queue with overflow close
 */
export class SseManager {
  private readonly config: SseConfig;
  private readonly byUser = new Map<number, Set<SseConnection>>();
  private readonly byChannel = new Map<string, Set<SseConnection>>();
  private readonly historyByUser = new Map<number, HistoryEntry[]>();
  private readonly historyOrder: Array<{ userId: number; id: number }> = [];
  private readonly connections = new Set<SseConnection>();
  private connectionCounter = 0;
  private eventCounter = 0;
  private keepAliveTimer: NodeJS.Timeout | null = null;
  private accepting = true;
  private drainResolver: (() => void) | null = null;

  constructor(config: Partial<SseConfig> = {}) {
    this.config = { ...getSseConfig(), ...config };
  }

  getConfig(): SseConfig {
    return this.config;
  }

  canConnect(userId: number): boolean {
    if (!this.accepting) {
      return false;
    }
    if (this.connections.size >= this.config.maxConnectionsTotal) {
      return false;
    }
    const userConns = this.byUser.get(userId);
    return (userConns?.size ?? 0) < this.config.maxConnectionsPerUser;
  }

  subscribe({ res, userId, channels, lastEventId }: SubscribeOptions): string {
    if (!this.accepting) {
      throw new Error('SSE manager is shutting down');
    }
    this.connectionCounter += 1;
    const id = `sse-${this.connectionCounter}`;
    const connection: SseConnection = {
      id,
      userId,
      channels: new Set(channels),
      res,
      lastEventId: 0,
      backpressured: false,
      queue: [],
      connected: true,
      cleanup: () => undefined,
    };

    const cleanup = () => this.closeConnection(connection);
    connection.cleanup = cleanup;

    if (!this.byUser.has(userId)) this.byUser.set(userId, new Set());
    this.byUser.get(userId)!.add(connection);
    for (const channel of channels) {
      if (!this.byChannel.has(channel)) this.byChannel.set(channel, new Set());
      this.byChannel.get(channel)!.add(connection);
    }
    this.connections.add(connection);
    sseActiveConnections.inc();
    sseConnectionsTotal.inc();
    sseConnectionsOpenedTotal.inc();
    sseConnectionsPerUser.inc({ userId: String(userId) });

    res.on('close', cleanup);
    res.on('error', () => {
      sseDeliveryErrorsTotal.inc({ error_type: 'stream' });
      this.closeConnection(connection, 'error');
    });

    // Initial confirmation event. No `id:` field on purpose: if it carried
    // id 0, EventSource would store 0 as Last-Event-ID and the next reconnect
    // would resume from 0 instead of the last received event (losing backlog).
    this.writeRaw(
      connection,
      formatSseFrame({
        event: 'connected',
        data: { connectionId: id, channels },
      })
    );

    // Replay missed events on reconnection (Last-Event-ID)
    if (lastEventId && lastEventId > 0) {
      sseReconnectionsTotal.inc();
      const history = this.historyByUser.get(userId) ?? [];
      for (const entry of history) {
        if (entry.id > lastEventId) {
          connection.lastEventId = Math.max(connection.lastEventId, entry.id);
          this.writeRaw(connection, formatSseFrame(entry));
        }
      }
    }

    this.scheduleIdle(connection);
    return id;
  }

  sendToUser(userId: number, event: string, data: unknown): number {
    const id = ++this.eventCounter;
    this.pushHistory(userId, { id, event, data });
    const targets = this.byUser.get(userId);
    if (!targets) return id;
    for (const connection of [...targets]) {
      connection.lastEventId = id;
      this.writeRaw(connection, formatSseFrame({ id, event, data }));
      this.markEvent(connection, event);
    }
    return id;
  }

  sendToChannel(channel: string, event: string, data: unknown): number {
    const id = ++this.eventCounter;
    const targets = this.byChannel.get(channel);
    if (!targets) return id;
    const seenUsers = new Set<number>();
    for (const connection of [...targets]) {
      if (!seenUsers.has(connection.userId)) {
        seenUsers.add(connection.userId);
        this.pushHistory(connection.userId, { id, event, data });
      }
      connection.lastEventId = id;
      this.writeRaw(connection, formatSseFrame({ id, event, data }));
      this.markEvent(connection, event);
    }
    return id;
  }

  broadcast(event: string, data: unknown): number {
    const id = ++this.eventCounter;
    const seenUsers = new Set<number>();
    for (const connection of [...this.connections]) {
      if (!seenUsers.has(connection.userId)) {
        seenUsers.add(connection.userId);
        this.pushHistory(connection.userId, { id, event, data });
      }
      connection.lastEventId = id;
      this.writeRaw(connection, formatSseFrame({ id, event, data }));
      this.markEvent(connection, event);
    }
    return id;
  }

  getStats(): SseStats {
    return {
      connections: this.connections.size,
      users: this.byUser.size,
      channels: this.byChannel.size,
    };
  }

  startKeepAlive(): void {
    if (this.keepAliveTimer) return;
    this.keepAliveTimer = setInterval(() => {
      for (const connection of [...this.connections]) {
        this.writeRaw(connection, ':keepalive\n\n');
      }
    }, this.config.keepAliveIntervalMs);
    this.keepAliveTimer.unref?.();
  }

  stopKeepAlive(): void {
    if (!this.keepAliveTimer) return;
    clearInterval(this.keepAliveTimer);
    this.keepAliveTimer = null;
  }

  closeConnection(
    connection: SseConnection,
    reason = 'client_disconnect'
  ): void {
    if (!connection.connected) return;
    connection.connected = false;
    if (connection.idleTimer) clearTimeout(connection.idleTimer);
    this.connections.delete(connection);
    const userSet = this.byUser.get(connection.userId);
    userSet?.delete(connection);
    if (userSet && userSet.size === 0) this.byUser.delete(connection.userId);
    for (const channel of connection.channels) {
      const channelSet = this.byChannel.get(channel);
      channelSet?.delete(connection);
      if (channelSet && channelSet.size === 0) this.byChannel.delete(channel);
    }
    sseActiveConnections.dec();
    sseConnectionsClosedTotal.inc({ close_reason: reason });
    sseConnectionsPerUser.dec({ userId: String(connection.userId) });
    if (!connection.res.writableEnded) {
      try {
        connection.res.end();
      } catch {
        // ignore end errors on already-closed responses
      }
    }
    if (this.connections.size === 0 && this.drainResolver) {
      this.drainResolver();
    }
  }

  async shutdown(): Promise<void> {
    // Stop accepting new connections first.
    this.accepting = false;
    this.stopKeepAlive();
    if (this.connections.size === 0) return;

    for (const connection of [...this.connections]) {
      this.writeRaw(
        connection,
        formatSseFrame({
          event: 'shutdown',
          data: { reason: 'server_shutdown' },
        })
      );
    }

    // Drain: wait up to `drainTimeoutMs` for clients to disconnect, then
    // forcibly close whatever remains.
    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.drainResolver = null;
        resolve();
      };
      const timer = setTimeout(done, this.config.drainTimeoutMs);
      timer.unref?.();
      this.drainResolver = done;
      if (this.connections.size === 0) done();
    });

    for (const connection of [...this.connections]) {
      this.closeConnection(connection, 'shutdown');
    }
  }

  private pushHistory(userId: number, entry: HistoryEntry): void {
    if (!this.historyByUser.has(userId)) this.historyByUser.set(userId, []);
    const history = this.historyByUser.get(userId)!;
    history.push(entry);
    this.historyOrder.push({ userId, id: entry.id });

    while (history.length > this.config.ringBufferSize) {
      const removed = history.shift();
      if (removed) this.removeFromHistoryOrder(userId, removed.id);
    }
    while (this.historyOrder.length > this.config.maxHistoryEntries) {
      const oldest = this.historyOrder.shift();
      if (!oldest) break;
      const userHistory = this.historyByUser.get(oldest.userId);
      if (!userHistory) continue;
      const idx = userHistory.findIndex((e) => e.id === oldest.id);
      if (idx >= 0) userHistory.splice(idx, 1);
      if (userHistory.length === 0) {
        this.historyByUser.delete(oldest.userId);
      }
    }
  }

  private removeFromHistoryOrder(userId: number, id: number): void {
    const idx = this.historyOrder.findIndex(
      (item) => item.userId === userId && item.id === id
    );
    if (idx >= 0) this.historyOrder.splice(idx, 1);
  }

  private markEvent(connection: SseConnection, event: string): void {
    sseEventsDeliveredTotal.inc({ event_type: event });
    this.scheduleIdle(connection);
  }

  private scheduleIdle(connection: SseConnection): void {
    if (connection.idleTimer) clearTimeout(connection.idleTimer);
    connection.idleTimer = setTimeout(() => {
      this.writeRaw(
        connection,
        formatSseFrame({ event: 'idle_timeout', data: { closed: true } })
      );
      this.closeConnection(connection, 'idle_timeout');
    }, this.config.idleTimeoutMs);
    connection.idleTimer.unref?.();
  }

  private writeRaw(connection: SseConnection, frame: string): void {
    if (!connection.connected) return;
    const { res } = connection;
    if (res.writableEnded || res.destroyed) {
      this.closeConnection(connection, 'error');
      return;
    }
    if (connection.backpressured) {
      if (connection.queue.length >= this.config.highWaterMark) {
        sseDeliveryErrorsTotal.inc({ error_type: 'overflow' });
        this.writeOverflow(connection);
        return;
      }
      connection.queue.push(frame);
      return;
    }
    try {
      const ok = res.write(frame);
      if (!ok) {
        connection.backpressured = true;
        const onDrain = () => {
          connection.backpressured = false;
          try {
            while (connection.queue.length > 0) {
              const next = connection.queue.shift()!;
              const ok = connection.res.write(next);
              if (!ok) {
                connection.backpressured = true;
                connection.res.once('drain', onDrain);
                return;
              }
            }
          } catch {
            sseDeliveryErrorsTotal.inc({ error_type: 'write' });
            this.closeConnection(connection, 'error');
          }
        };
        res.once('drain', onDrain);
      }
    } catch {
      sseDeliveryErrorsTotal.inc({ error_type: 'write' });
      this.closeConnection(connection, 'error');
    }
  }

  private writeOverflow(connection: SseConnection): void {
    try {
      connection.res.write(
        formatSseFrame({
          event: 'overflow',
          data: { closed: true, reason: 'backpressure' },
        })
      );
    } catch {
      // ignore
    }
    this.closeConnection(connection, 'error');
  }
}
