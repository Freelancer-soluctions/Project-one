import { describe, it, expect, vi } from 'vitest';
import { EventEmitter } from 'events';
import { createBusBridge } from './busBridge.js';
import { BUS_EVENTS } from '../common/notificationBus.js';

describe('SSE bus bridge (Unit)', () => {
  it('forwards mention:created to the mentioned user SSE channel', () => {
    const bus = new EventEmitter();
    const manager = { sendToUser: vi.fn() };
    const bridge = createBusBridge({
      manager: manager as never,
      bus,
    });

    bus.emit(BUS_EVENTS.MENTION_CREATED, {
      noteId: 3,
      noteTitle: 'Note',
      mentionedByUserId: 1,
      mentionedUserId: 7,
      excerpt: 'hey',
    });

    expect(manager.sendToUser).toHaveBeenCalledWith(
      7,
      'mention:new',
      expect.objectContaining({
        type: 'mention:new',
        payload: expect.objectContaining({
          noteId: 3,
          noteTitle: 'Note',
          mentionedByUserId: 1,
          excerpt: 'hey',
        }),
      })
    );
    bridge.dispose();
  });

  it('forwards mention:read to the acting user SSE channel', () => {
    const bus = new EventEmitter();
    const manager = { sendToUser: vi.fn() };
    createBusBridge({ manager: manager as never, bus });

    bus.emit(BUS_EVENTS.MENTION_READ, {
      userId: 7,
      mentionIds: [1, 2],
    });

    expect(manager.sendToUser).toHaveBeenCalledWith(7, 'mention:read', {
      mentionIds: [1, 2],
    });
  });

  it('ignores Redis-originated bus events to avoid loops', () => {
    const bus = new EventEmitter();
    const manager = { sendToUser: vi.fn() };
    createBusBridge({ manager: manager as never, bus });

    bus.emit(BUS_EVENTS.MENTION_CREATED, {
      mentionedUserId: 7,
      _origin: 'redis',
    });
    bus.emit(BUS_EVENTS.MENTION_READ, { userId: 7, _origin: 'redis' });

    expect(manager.sendToUser).not.toHaveBeenCalled();
  });

  it('forwards event:reminder to the target user SSE channel', () => {
    const bus = new EventEmitter();
    const manager = { sendToUser: vi.fn() };
    createBusBridge({ manager: manager as never, bus });

    bus.emit(BUS_EVENTS.EVENT_REMINDER, {
      userId: 7,
      eventId: 5,
      eventTitle: 'Reunión',
      type: '24h',
      eventStart: '2099-01-01T10:00:00.000Z',
      timestamp: '2026-01-01T00:00:00.000Z',
    });

    expect(manager.sendToUser).toHaveBeenCalledWith(7, 'event:reminder', {
      eventId: 5,
      eventTitle: 'Reunión',
      type: '24h',
      eventStart: '2099-01-01T10:00:00.000Z',
      timestamp: '2026-01-01T00:00:00.000Z',
    });
  });

  it('forwards waitlist-promoted and event-cancelled lifecycle events', () => {
    const bus = new EventEmitter();
    const manager = { sendToUser: vi.fn() };
    createBusBridge({ manager: manager as never, bus });

    bus.emit(BUS_EVENTS.WAITLIST_PROMOTED, {
      userId: 7,
      eventId: 5,
      eventTitle: 'Reunión',
      timestamp: '2026-01-01T00:00:00.000Z',
    });
    expect(manager.sendToUser).toHaveBeenCalledWith(
      7,
      'event:waitlist-promoted',
      {
        eventId: 5,
        eventTitle: 'Reunión',
        timestamp: '2026-01-01T00:00:00.000Z',
      }
    );

    bus.emit(BUS_EVENTS.EVENT_CANCELLED, {
      userId: 8,
      eventId: 6,
      eventTitle: 'Conferencia',
      timestamp: '2026-01-01T00:00:00.000Z',
    });
    expect(manager.sendToUser).toHaveBeenCalledWith(8, 'event:cancelled', {
      eventId: 6,
      eventTitle: 'Conferencia',
      timestamp: '2026-01-01T00:00:00.000Z',
    });
  });

  it('logs delivery failures and keeps processing subsequent events', () => {
    const bus = new EventEmitter();
    const manager = {
      sendToUser: vi
        .fn()
        .mockImplementationOnce(() => {
          throw new Error('write failed');
        })
        .mockImplementation(() => undefined),
    };
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    createBusBridge({ manager: manager as never, bus });

    expect(() =>
      bus.emit(BUS_EVENTS.MENTION_READ, { userId: 7, mentionIds: [1] })
    ).not.toThrow();
    bus.emit(BUS_EVENTS.MENTION_READ, { userId: 7, mentionIds: [2] });

    expect(manager.sendToUser).toHaveBeenCalledTimes(2);
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it('publishes to the optional Redis bridge and stops after dispose', () => {
    const bus = new EventEmitter();
    const manager = { sendToUser: vi.fn() };
    const redisBridge = { publish: vi.fn() };
    const bridge = createBusBridge({
      manager: manager as never,
      bus,
      redisBridge: redisBridge as never,
    });

    bus.emit(BUS_EVENTS.MENTION_READ, { userId: 7, mentionIds: [4] });
    expect(redisBridge.publish).toHaveBeenCalledWith(
      'mention:read',
      { type: 'user', userId: 7 },
      { mentionIds: [4] }
    );

    bridge.dispose();
    bus.emit(BUS_EVENTS.MENTION_READ, { userId: 7, mentionIds: [5] });
    expect(manager.sendToUser).toHaveBeenCalledTimes(1);
  });
});
