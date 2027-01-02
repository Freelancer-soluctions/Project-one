import { axiosPrivate } from '@/config/axios';

/**
 * Event names emitted by the SSE server (server → client).
 */
export const SSE_EVENTS = {
  CONNECTED: 'connected',
  MENTION_NEW: 'mention:new',
  MENTION_READ: 'mention:read',
  EVENT_REMINDER: 'event:reminder',
  WAITLIST_PROMOTED: 'event:waitlist-promoted',
  EVENT_CANCELLED: 'event:cancelled',
  SHUTDOWN: 'shutdown',
  OVERFLOW: 'overflow',
  IDLE_TIMEOUT: 'idle_timeout',
};

const KNOWN_EVENTS = Object.values(SSE_EVENTS);
const MAX_CONSECUTIVE_ERRORS = 3;
const RECONNECT_DELAY_MS = 2000;
const DEFAULT_BASE_URL =
  import.meta.env.VITE_API_URL || 'http://localhost:3000/api/v1';

/**
 * Fetches a short-lived SSE ticket using the authenticated axios instance.
 * @returns {Promise<string>} Ticket for the subscribe endpoint.
 */
export const fetchSseTicket = async () => {
  const res = await axiosPrivate.get('/sse/ticket');
  return res?.data?.data?.ticket;
};

/**
 * Shared SSE connection manager: refcounted single EventSource per session,
 * short-lived ticket exchange, event dispatch and bounded reconnection.
 */
class SseClient {
  /**
   * @param {Object} [deps] - Injectable dependencies (tests).
   * @param {Function} [deps.EventSourceImpl] - EventSource constructor.
   * @param {Function} [deps.ticketFetcher] - Async () => ticket.
   * @param {string} [deps.baseUrl] - API base URL including /api/v1.
   * @param {Function} [deps.setTimeoutImpl] - Timer implementation.
   * @param {Function} [deps.clearTimeoutImpl] - Timer cleanup implementation.
   * @param {string[]} [deps.events] - Known event names.
   */
  constructor(deps = {}) {
    this.EventSourceImpl = deps.EventSourceImpl ?? null;
    this.ticketFetcher = deps.ticketFetcher ?? fetchSseTicket;
    this.baseUrl = deps.baseUrl ?? DEFAULT_BASE_URL;
    this.setTimeoutImpl = deps.setTimeoutImpl ?? setTimeout;
    this.clearTimeoutImpl = deps.clearTimeoutImpl ?? clearTimeout;
    this.events = deps.events ?? KNOWN_EVENTS;
    this.source = null;
    this.status = 'closed';
    this.errorCount = 0;
    this.reconnectTimer = null;
    this.refCount = 0;
    this.connecting = false;
    this.currentChannels = [];
    this.handlers = new Map();
    this.statusListeners = new Set();
    this.attachedEvents = new Set();
  }

  getStatus = () => this.status;

  getRefCount = () => this.refCount;

  onStatus = (listener) => {
    this.statusListeners.add(listener);
    listener(this.status);
    return () => this.statusListeners.delete(listener);
  };

  subscribe = (event, handler) => {
    if (!this.handlers.has(event)) this.handlers.set(event, new Set());
    this.handlers.get(event).add(handler);
    if (this.source) this.attachEventListeners(this.source);
    return () => {
      this.handlers.get(event)?.delete(handler);
    };
  };

  retain = ({ channels = [] } = {}) => {
    this.refCount += 1;
    this.currentChannels = channels;
    if (this.refCount === 1) {
      this.errorCount = 0;
      void this.connect();
    }
    return () => {
      this.refCount = Math.max(0, this.refCount - 1);
      if (this.refCount === 0) this.disconnect();
    };
  };

  disconnect = () => {
    if (this.reconnectTimer) {
      this.clearTimeoutImpl(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.disconnectSource();
    this.setStatus('closed');
  };

  refresh = () => {
    this.errorCount = 0;
    this.disconnect();
    if (this.refCount > 0) void this.connect();
  };

  setStatus = (next) => {
    if (this.status === next) return;
    this.status = next;
    for (const listener of [...this.statusListeners]) listener(this.status);
  };

  emitLocal = (event, payload) => {
    for (const handler of [...(this.handlers.get(event) ?? [])]) {
      handler(payload);
    }
  };

  handleIncoming = (event, eventObj) => {
    let data = eventObj?.data;
    try {
      data = data === undefined ? undefined : JSON.parse(String(data));
    } catch {
      // keep raw string when payload is not JSON
    }
    if (event === SSE_EVENTS.CONNECTED) {
      this.errorCount = 0;
      this.setStatus('open');
    }
    this.emitLocal(event, data);
  };

  attachEventListeners = (es) => {
    const names = new Set([...this.events, ...this.handlers.keys()]);
    for (const name of names) {
      if (this.attachedEvents.has(name)) continue;
      this.attachedEvents.add(name);
      es.addEventListener(name, (eventObj) =>
        this.handleIncoming(name, eventObj)
      );
    }
  };

  disconnectSource = () => {
    if (this.source) {
      try {
        this.source.close();
      } catch {
        // ignore close errors on already closed sources
      }
      this.source = null;
    }
    this.attachedEvents.clear();
  };

  scheduleReconnect = () => {
    if (this.reconnectTimer) return;
    this.reconnectTimer = this.setTimeoutImpl(() => {
      this.reconnectTimer = null;
      if (this.refCount > 0) void this.connect();
    }, RECONNECT_DELAY_MS);
  };

  createSource = (ticket) => {
    const ES = this.EventSourceImpl ?? globalThis.EventSource;
    const params = new URLSearchParams({ ticket });
    if (this.currentChannels.length > 0) {
      params.set('channels', this.currentChannels.join(','));
    }
    return new ES(`${this.baseUrl}/sse/subscribe?${params.toString()}`, {
      withCredentials: true,
    });
  };

  connect = async () => {
    if (this.connecting || this.source) return;
    if (!(this.EventSourceImpl ?? globalThis.EventSource)) {
      this.setStatus('closed');
      return;
    }
    this.connecting = true;
    this.setStatus('connecting');
    try {
      const ticket = await this.ticketFetcher();
      if (!ticket) throw new Error('SSE ticket unavailable');
      if (this.refCount <= 0) return;
      this.openSource(this.createSource(ticket));
    } catch (error) {
      const status = error?.response?.status;
      if (status === 401 || status === 403) {
        this.handleAuthFailure();
      } else {
        this.handleConnectError();
      }
    } finally {
      this.connecting = false;
    }
  };

  openSource = (es) => {
    this.source = es;
    this.attachedEvents.clear();
    this.attachEventListeners(es);
    es.onopen = () => {
      this.errorCount = 0;
      this.setStatus('open');
    };
    es.onerror = () => {
      this.errorCount += 1;
      this.disconnectSource();
      this.setStatus('error');
      if (this.errorCount < MAX_CONSECUTIVE_ERRORS) this.scheduleReconnect();
    };
  };

  handleConnectError = () => {
    this.errorCount += 1;
    this.setStatus('error');
    if (this.errorCount < MAX_CONSECUTIVE_ERRORS) this.scheduleReconnect();
  };

  handleAuthFailure = () => {
    // Auth failures (401/403) must never retry automatically: reconnecting
    // with the same invalid session would loop until the error limit.
    this.errorCount = MAX_CONSECUTIVE_ERRORS;
    this.disconnectSource();
    this.setStatus('error');
  };
}

/** Factory for the SSE client (used by unit tests with injected deps). */
export const createSseClient = (deps = {}) => new SseClient(deps);

const sseClient = createSseClient();

export default sseClient;
