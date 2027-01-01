import { describe, expect, it, vi, beforeEach } from 'vitest';

const { axiosPrivateGet } = vi.hoisted(() => ({ axiosPrivateGet: vi.fn() }));

vi.mock('@/config/axios', () => ({
  axiosPrivate: { get: axiosPrivateGet },
}));

import { createSseClient, fetchSseTicket, SSE_EVENTS } from './sseClient';

class FakeEventSource {
  constructor(url) {
    this.url = url;
    this.listeners = new Map();
    this.closed = false;
    this.onopen = null;
    this.onerror = null;
    FakeEventSource.instances.push(this);
  }

  addEventListener(name, cb) {
    if (!this.listeners.has(name)) this.listeners.set(name, []);
    this.listeners.get(name).push(cb);
  }

  emit(name, data) {
    const eventObj = { data: JSON.stringify(data) };
    for (const cb of this.listeners.get(name) ?? []) cb(eventObj);
  }

  close() {
    this.closed = true;
  }
}
FakeEventSource.instances = [];

const createClient = (overrides = {}) =>
  createSseClient({
    EventSourceImpl: FakeEventSource,
    ticketFetcher: () => Promise.resolve('ticket-1'),
    baseUrl: 'http://api.test/api/v1',
    setTimeoutImpl: (cb) => {
      cb.__cb = cb;
      return cb;
    },
    clearTimeoutImpl: () => {},
    ...overrides,
  });

describe('sseClient (Unit)', () => {
  beforeEach(() => {
    FakeEventSource.instances = [];
    axiosPrivateGet.mockReset();
  });

  it('fetches the ticket from the authenticated endpoint response body', async () => {
    axiosPrivateGet.mockResolvedValue({
      data: { success: true, data: { ticket: 'abc' } },
    });
    await expect(fetchSseTicket()).resolves.toBe('abc');
    expect(axiosPrivateGet).toHaveBeenCalledWith('/sse/ticket');
  });

  it('retains a connection with ticket + channels and dispatches events', async () => {
    const client = createClient();
    const statuses = [];
    const offStatus = client.onStatus((s) => statuses.push(s));

    const release = client.retain({ channels: ['user:7', 'global'] });
    await Promise.resolve();
    await Promise.resolve();

    expect(FakeEventSource.instances).toHaveLength(1);
    const es = FakeEventSource.instances[0];
    expect(es.url).toContain('/sse/subscribe?ticket=ticket-1');
    expect(es.url).toContain('channels=user%3A7%2Cglobal');

    es.onopen();
    expect(statuses).toContain('open');

    const received = [];
    const offSub = client.subscribe(SSE_EVENTS.MENTION_NEW, (data) =>
      received.push(data)
    );
    es.emit(SSE_EVENTS.MENTION_NEW, { payload: { noteId: 1 } });
    expect(received).toEqual([{ payload: { noteId: 1 } }]);
    offSub();
    es.emit(SSE_EVENTS.MENTION_NEW, { payload: { noteId: 2 } });
    expect(received).toHaveLength(1);

    release();
    expect(es.closed).toBe(true);
    expect(client.getStatus()).toBe('closed');
    offStatus();
  });

  it('reconnects with a fresh ticket after errors and stops after 3 consecutive errors', async () => {
    const timers = [];
    const ticketFetcher = vi.fn(() => Promise.resolve('ticket-x'));
    const client = createClient({
      ticketFetcher,
      setTimeoutImpl: (cb) => {
        timers.push(cb);
        return cb;
      },
    });

    client.retain();
    await Promise.resolve();
    await Promise.resolve();
    expect(FakeEventSource.instances).toHaveLength(1);

    // First error schedules a reconnect
    FakeEventSource.instances[0].onerror();
    expect(client.getStatus()).toBe('error');
    expect(timers).toHaveLength(1);
    timers.shift()();
    await Promise.resolve();
    await Promise.resolve();
    expect(FakeEventSource.instances).toHaveLength(2);

    // Second error schedules reconnect
    FakeEventSource.instances[1].onerror();
    timers.shift()();
    await Promise.resolve();
    await Promise.resolve();
    expect(FakeEventSource.instances).toHaveLength(3);

    // Third error reaches the limit: no new reconnect
    FakeEventSource.instances[2].onerror();
    expect(timers).toHaveLength(0);
    expect(client.getStatus()).toBe('error');
  });

  it('does not retry after an auth failure (401/403) fetching the ticket', async () => {
    const timers = [];
    const ticketFetcher = vi.fn(() =>
      Promise.reject({ response: { status: 401 } })
    );
    const client = createClient({
      ticketFetcher,
      setTimeoutImpl: (cb) => {
        timers.push(cb);
        return cb;
      },
    });

    client.retain();
    await Promise.resolve();
    await Promise.resolve();

    expect(ticketFetcher).toHaveBeenCalledTimes(1);
    expect(timers).toHaveLength(0);
    expect(client.getStatus()).toBe('error');
  });

  it('refresh reconnects with a fresh ticket', async () => {
    const ticketFetcher = vi.fn(() => Promise.resolve('ticket-y'));
    const client = createClient({ ticketFetcher });
    client.retain();
    await Promise.resolve();
    await Promise.resolve();
    expect(FakeEventSource.instances).toHaveLength(1);

    client.refresh();
    await Promise.resolve();
    await Promise.resolve();
    expect(FakeEventSource.instances).toHaveLength(2);
    expect(FakeEventSource.instances[0].closed).toBe(true);
  });
});
