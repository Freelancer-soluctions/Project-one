import { describe, it, expect, vi, afterEach } from 'vitest';
import type { Response } from 'express';
import { SseManager, formatSseFrame } from './SseManager.js';

interface FakeResponse extends Response {
  frames: string[];
  emitEvent: (event: string) => void;
  writeResult: boolean;
}

const createResponse = (): FakeResponse => {
  const listeners: Record<string, Array<() => void>> = {};
  const res = {
    writableEnded: false,
    destroyed: false,
    writeResult: true,
    frames: [] as string[],
    write: vi.fn((chunk: string) => {
      res.frames.push(chunk);
      return res.writeResult;
    }),
    end: vi.fn(() => {
      res.writableEnded = true;
    }),
    on: vi.fn((event: string, cb: () => void) => {
      listeners[event] = [...(listeners[event] ?? []), cb];
      return res;
    }),
    once: vi.fn((event: string, cb: () => void) => {
      listeners[event] = [...(listeners[event] ?? []), cb];
      return res;
    }),
    emitEvent: (event: string) => {
      for (const cb of listeners[event] ?? []) cb();
    },
  };
  return res as unknown as FakeResponse;
};

describe('SseManager (Unit)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('formats SSE frames with optional id', () => {
    expect(formatSseFrame({ id: 3, event: 'ping', data: { a: 1 } })).toBe(
      'id: 3\nevent: ping\ndata: {"a":1}\n\n'
    );
    expect(formatSseFrame({ event: 'ping', data: null })).toBe(
      'event: ping\ndata: null\n\n'
    );
  });

  it('registers a connection, sends connected event and delivers user events', () => {
    const manager = new SseManager({ idleTimeoutMs: 60_000 });
    const res = createResponse();

    manager.subscribe({ res, userId: 7, channels: ['user:7', 'global'] });
    expect(res.frames[0]).toContain('event: connected');
    // No `id:` on the connected frame: otherwise EventSource would overwrite
    // its Last-Event-ID with 0 and skip replay on the next reconnect.
    expect(res.frames[0]).not.toMatch(/^id:/);
    expect(manager.getStats()).toEqual({
      connections: 1,
      users: 1,
      channels: 2,
    });

    manager.sendToUser(7, 'mention:new', { hello: 'world' });
    const frame = res.frames[res.frames.length - 1]!;
    expect(frame).toContain('event: mention:new');
    expect(frame).toContain('"hello":"world"');
    expect(frame).toMatch(/^id: 1\n/);
  });

  it('delivers to channels and broadcasts without duplicating history', () => {
    const manager = new SseManager({ idleTimeoutMs: 60_000 });
    const resA = createResponse();
    const resB = createResponse();
    manager.subscribe({ res: resA, userId: 1, channels: ['global'] });
    manager.subscribe({ res: resB, userId: 2, channels: ['event:5'] });

    manager.sendToChannel('event:5', 'event:updated', { id: 5 });
    expect(
      resB.frames.some(
        (f) =>
          f.includes('event: updated') || f.includes('event: event:updated')
      )
    ).toBe(true);
    expect(resA.frames.some((f) => f.includes('event:updated'))).toBe(false);

    manager.broadcast('global:notice', { text: 'hi' });
    expect(resA.frames.some((f) => f.includes('global:notice'))).toBe(true);
    expect(resB.frames.some((f) => f.includes('global:notice'))).toBe(true);
  });

  it('enforces per-user and total connection limits', () => {
    const manager = new SseManager({
      maxConnectionsPerUser: 1,
      maxConnectionsTotal: 2,
      idleTimeoutMs: 60_000,
    });
    expect(manager.canConnect(7)).toBe(true);
    manager.subscribe({
      res: createResponse(),
      userId: 7,
      channels: ['user:7'],
    });
    expect(manager.canConnect(7)).toBe(false);
    expect(manager.canConnect(8)).toBe(true);
    manager.subscribe({
      res: createResponse(),
      userId: 8,
      channels: ['user:8'],
    });
    expect(manager.canConnect(9)).toBe(false);
  });

  it('replays missed events after Last-Event-ID on reconnection', () => {
    const manager = new SseManager({
      idleTimeoutMs: 60_000,
      ringBufferSize: 2,
    });
    const resA = createResponse();
    manager.subscribe({ res: resA, userId: 7, channels: ['user:7'] });
    const receivedId = manager.sendToUser(7, 'mention:new', { n: 1 });

    // Client disconnects; one event is emitted while offline (stored in history)
    resA.emitEvent('close');
    const missedId = manager.sendToUser(7, 'mention:new', { n: 2 });

    const resB = createResponse();
    manager.subscribe({
      res: resB,
      userId: 7,
      channels: ['user:7'],
      lastEventId: receivedId,
    });

    expect(
      resB.frames.some(
        (f) => f.includes(`id: ${missedId}`) && f.includes('mention:new')
      )
    ).toBe(true);
    expect(resB.frames.some((f) => f.includes(`id: ${receivedId}\n`))).toBe(
      false
    );
  });

  it('bounds replay history with the global maxHistoryEntries limit', () => {
    const manager = new SseManager({
      idleTimeoutMs: 60_000,
      ringBufferSize: 10,
      maxHistoryEntries: 2,
    });
    const res = createResponse();
    manager.subscribe({ res, userId: 7, channels: ['user:7'] });
    manager.sendToUser(7, 'e1', { n: 1 });
    const secondId = manager.sendToUser(7, 'e2', { n: 2 });
    const thirdId = manager.sendToUser(7, 'e3', { n: 3 });

    const reconnected = createResponse();
    manager.subscribe({
      res: reconnected,
      userId: 7,
      channels: ['user:7'],
      lastEventId: 0,
    });
    // subscribe with lastEventId 0 does not replay; force replay with id below second
    const reconnected2 = createResponse();
    manager.subscribe({
      res: reconnected2,
      userId: 7,
      channels: ['user:7'],
      lastEventId: secondId - 1,
    });
    const frames = reconnected2.frames.join('');
    expect(frames).toContain(`id: ${secondId}`);
    expect(frames).toContain(`id: ${thirdId}`);
    expect(frames).not.toContain('event: e1');
  });

  it('starts and stops keepalive heartbeats', () => {
    vi.useFakeTimers();
    const manager = new SseManager({
      keepAliveIntervalMs: 1000,
      idleTimeoutMs: 60_000,
    });
    const res = createResponse();
    manager.subscribe({ res, userId: 7, channels: ['user:7'] });
    manager.startKeepAlive();
    vi.advanceTimersByTime(1000);
    expect(res.frames[res.frames.length - 1]).toBe(':keepalive\n\n');
    manager.stopKeepAlive();
    vi.advanceTimersByTime(2000);
    expect(res.frames.filter((f) => f === ':keepalive\n\n').length).toBe(1);
  });

  it('closes idle connections after the idle timeout', () => {
    vi.useFakeTimers();
    const manager = new SseManager({ idleTimeoutMs: 1000 });
    const res = createResponse();
    manager.subscribe({ res, userId: 7, channels: ['user:7'] });
    vi.advanceTimersByTime(1000);
    expect(res.writableEnded).toBe(true);
    expect(manager.getStats().connections).toBe(0);
    expect(res.frames.some((f) => f.includes('idle_timeout'))).toBe(true);
  });

  it('queues and closes overflowing backpressured connections', () => {
    const manager = new SseManager({
      idleTimeoutMs: 60_000,
      highWaterMark: 1,
    });
    const res = createResponse();
    res.writeResult = false;
    manager.subscribe({ res, userId: 7, channels: ['user:7'] });
    manager.sendToUser(7, 'e1', { a: 1 });
    manager.sendToUser(7, 'e2', { a: 2 });
    manager.sendToUser(7, 'e3', { a: 3 });
    expect(res.frames.some((f) => f.includes('overflow'))).toBe(true);
    expect(manager.getStats().connections).toBe(0);
  });

  it('cleans up maps when the stream closes', () => {
    const manager = new SseManager({ idleTimeoutMs: 60_000 });
    const res = createResponse();
    manager.subscribe({ res, userId: 7, channels: ['user:7', 'global'] });
    res.emitEvent('close');
    expect(manager.getStats()).toEqual({
      connections: 0,
      users: 0,
      channels: 0,
    });
  });

  it('shutdown stops accepting connections, sends shutdown event and drains', async () => {
    const manager = new SseManager({
      idleTimeoutMs: 60_000,
      drainTimeoutMs: 20,
    });
    const res = createResponse();
    manager.subscribe({ res, userId: 7, channels: ['user:7'] });

    const shutdownPromise = manager.shutdown();
    expect(manager.canConnect(7)).toBe(false);
    expect(() =>
      manager.subscribe({
        res: createResponse(),
        userId: 7,
        channels: ['user:7'],
      })
    ).toThrow('shutting down');
    expect(res.frames.some((f) => f.includes('event: shutdown'))).toBe(true);

    await shutdownPromise;
    expect(manager.getStats().connections).toBe(0);
    expect(res.writableEnded).toBe(true);
  });

  it('shutdown resolves early when clients disconnect during drain', async () => {
    const manager = new SseManager({
      idleTimeoutMs: 60_000,
      drainTimeoutMs: 5000,
    });
    const res = createResponse();
    manager.subscribe({ res, userId: 7, channels: ['user:7'] });

    const startedAt = Date.now();
    const shutdownPromise = manager.shutdown();
    res.emitEvent('close');
    await shutdownPromise;
    expect(Date.now() - startedAt).toBeLessThan(1000);
  });
});
