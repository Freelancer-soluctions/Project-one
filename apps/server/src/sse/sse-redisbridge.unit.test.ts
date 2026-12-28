import { describe, it, expect, vi, beforeEach } from 'vitest';

const { RedisMock } = vi.hoisted(() => {
  class RedisMock {
    static instances: RedisMock[] = [];
    static failConnect = false;
    url: string;
    options: Record<string, unknown>;
    connect = vi.fn(() => Promise.resolve());
    quit = vi.fn(() => Promise.resolve());
    psubscribe = vi.fn(() => Promise.resolve());
    publish = vi.fn(() => Promise.resolve(1));
    handlers: Record<string, (...args: unknown[]) => void> = {};
    on = vi.fn((event: string, cb: (...args: unknown[]) => void) => {
      this.handlers[event] = cb;
      return this;
    });
    constructor(url: string, options: Record<string, unknown> = {}) {
      this.url = url;
      this.options = options;
      if (RedisMock.failConnect) {
        this.connect.mockRejectedValue(new Error('connection refused'));
      }
      RedisMock.instances.push(this);
    }
  }
  return { RedisMock };
});

vi.mock('ioredis', () => ({ Redis: RedisMock }));

import { SseRedisBridge } from './redisBridge.js';

describe('SSE Redis bridge (Unit)', () => {
  beforeEach(() => {
    RedisMock.instances = [];
    RedisMock.failConnect = false;
  });

  it('connects pub/sub clients with backoff strategy and subscribes sse:*', async () => {
    const manager = { sendToUser: vi.fn(), sendToChannel: vi.fn() };
    const bridge = new SseRedisBridge(
      manager as never,
      'redis://localhost:6379'
    );

    await bridge.start();

    expect(RedisMock.instances).toHaveLength(2);
    const [pub, sub] = RedisMock.instances;
    expect(pub!.url).toBe('redis://localhost:6379');
    expect(pub!.connect).toHaveBeenCalledTimes(1);
    expect(sub!.connect).toHaveBeenCalledTimes(1);
    expect(sub!.psubscribe).toHaveBeenCalledWith('sse:*');
    expect(sub!.on).toHaveBeenCalledWith('pmessage', expect.any(Function));
    const retry = pub!.options['retryStrategy'] as (t: number) => number;
    expect(retry(1)).toBe(2000);
    expect(retry(10)).toBe(30000);
  });

  it('publishes events to sse:<event> channels', async () => {
    const manager = { sendToUser: vi.fn(), sendToChannel: vi.fn() };
    const bridge = new SseRedisBridge(
      manager as never,
      'redis://localhost:6379'
    );
    await bridge.start();
    const pub = RedisMock.instances[0]!;

    bridge.publish('mention:read', { type: 'user', userId: 7 }, { a: 1 });

    expect(pub.publish).toHaveBeenCalledWith(
      'sse:mention:read',
      expect.any(String)
    );
    const [channel, raw] = pub.publish.mock.calls[0] as unknown as [
      string,
      string,
    ];
    expect(channel).toBe('sse:mention:read');
    const published = JSON.parse(raw) as Record<string, unknown>;
    expect(published).toMatchObject({
      event: 'mention:read',
      target: { type: 'user', userId: 7 },
      data: { a: 1 },
    });
    expect(typeof published['origin']).toBe('string');
    expect((published['origin'] as string).length).toBeGreaterThan(0);
  });

  it('ignores its own published messages (no self-echo duplicate delivery)', async () => {
    const manager = { sendToUser: vi.fn(), sendToChannel: vi.fn() };
    const bridge = new SseRedisBridge(
      manager as never,
      'redis://localhost:6379'
    );
    await bridge.start();
    const pub = RedisMock.instances[0]!;
    const sub = RedisMock.instances[1]!;
    const onMessage = sub.handlers['pmessage']!;

    bridge.publish('mention:read', { type: 'user', userId: 7 }, { a: 1 });
    const raw = (pub.publish.mock.calls[0] as unknown as [string, string])[1];
    onMessage('sse:*', 'sse:mention:read', raw);

    expect(manager.sendToUser).not.toHaveBeenCalled();
  });

  it('delivers Redis messages to local user and channel connections', async () => {
    const manager = { sendToUser: vi.fn(), sendToChannel: vi.fn() };
    const bridge = new SseRedisBridge(
      manager as never,
      'redis://localhost:6379'
    );
    await bridge.start();
    const sub = RedisMock.instances[1]!;
    const onMessage = sub.handlers['pmessage']!;

    onMessage(
      'sse:*',
      'sse:mention:new',
      JSON.stringify({
        event: 'mention:new',
        target: { type: 'user', userId: 7 },
        data: { payload: { noteId: 1 } },
      })
    );
    onMessage(
      'sse:*',
      'sse:event:updated',
      JSON.stringify({
        event: 'event:updated',
        target: { type: 'channel', channel: 'event:3' },
        data: { id: 3 },
      })
    );
    // Malformed messages are ignored without throwing
    onMessage('sse:*', 'sse:bad', 'not-json');

    expect(manager.sendToUser).toHaveBeenCalledWith(7, 'mention:new', {
      payload: { noteId: 1 },
    });
    expect(manager.sendToChannel).toHaveBeenCalledWith(
      'event:3',
      'event:updated',
      {
        id: 3,
      }
    );
  });

  it('quits clients on stop and disables publishing', async () => {
    const manager = { sendToUser: vi.fn(), sendToChannel: vi.fn() };
    const bridge = new SseRedisBridge(
      manager as never,
      'redis://localhost:6379'
    );
    await bridge.start();
    const [pub, sub] = RedisMock.instances;

    await bridge.stop();
    bridge.publish('x', { type: 'user', userId: 1 }, {});

    expect(pub!.quit).toHaveBeenCalledTimes(1);
    expect(sub!.quit).toHaveBeenCalledTimes(1);
    expect(pub!.publish).not.toHaveBeenCalled();
  });

  it('disables itself when Redis connection fails', async () => {
    RedisMock.failConnect = true;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const manager = { sendToUser: vi.fn(), sendToChannel: vi.fn() };
    const bridge = new SseRedisBridge(
      manager as never,
      'redis://localhost:6379'
    );

    await expect(bridge.start()).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
    RedisMock.failConnect = false;
    warn.mockRestore();
  });
});
