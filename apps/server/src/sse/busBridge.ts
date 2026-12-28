import type { EventEmitter } from 'events';
import { getBus, BUS_EVENTS } from '../common/notificationBus.js';
import type { SseManager } from './SseManager.js';
import type { SseRedisBridge } from './redisBridge.js';

interface MentionCreatedPayload {
  noteId: number;
  noteTitle: string;
  mentionedByUserId: number;
  mentionedUserId: number;
  excerpt: string;
  _origin?: string;
}

interface MentionReadPayload {
  userId: number;
  mentionIds?: number[];
  _origin?: string;
}

interface EventReminderPayload {
  userId: number;
  eventId: number;
  eventTitle: string;
  type: '24h' | '1h';
  eventStart: string;
  timestamp: string;
  _origin?: string;
}

interface EventLifecyclePayload {
  userId: number;
  eventId: number;
  eventTitle: string;
  timestamp: string;
  _origin?: string;
}

export interface BusBridgeOptions {
  manager: SseManager;
  bus?: EventEmitter;
  redisBridge?: SseRedisBridge | null;
}

export interface BusBridge {
  dispose: () => void;
}

/**
 * Bridges `notificationBus` events to SSE delivery.
 * Redis-originated events (`_origin === 'redis'`) are ignored to avoid loops.
 */
// eslint-disable-next-line max-lines-per-function -- bridge wiring is a single cohesive setup
export const createBusBridge = ({
  manager,
  bus = getBus(),
  redisBridge = null,
}: BusBridgeOptions): BusBridge => {
  const forwardToUser = (event: string, userId: number, data: unknown) => {
    try {
      manager.sendToUser(userId, event, data);
    } catch (error) {
      console.error(
        `❌ Error entregando evento SSE "${event}" al usuario ${userId}:`,
        error instanceof Error ? error.message : String(error)
      );
    }
    try {
      redisBridge?.publish(event, { type: 'user', userId }, data);
    } catch (error) {
      console.error(
        `❌ Error publicando evento SSE "${event}" en Redis:`,
        error instanceof Error ? error.message : String(error)
      );
    }
  };

  const safe =
    <T>(handler: (payload: T) => void) =>
    (payload: T): void => {
      try {
        handler(payload);
      } catch (error) {
        console.error(
          '❌ Error procesando evento de notificationBus para SSE:',
          error instanceof Error ? error.message : String(error)
        );
      }
    };

  const onMentionCreated = (payload: MentionCreatedPayload) => {
    if (!payload || payload._origin === 'redis') return;
    const mentionedUserId = Number(payload.mentionedUserId);
    if (!Number.isInteger(mentionedUserId) || mentionedUserId <= 0) return;
    forwardToUser('mention:new', mentionedUserId, {
      type: 'mention:new',
      payload: {
        noteId: payload.noteId,
        noteTitle: payload.noteTitle,
        mentionedByUserId: payload.mentionedByUserId,
        excerpt: payload.excerpt,
        timestamp: new Date().toISOString(),
      },
    });
  };

  const onMentionRead = (payload: MentionReadPayload) => {
    if (!payload || payload._origin === 'redis') return;
    const userId = Number(payload.userId);
    if (!Number.isInteger(userId) || userId <= 0) return;
    forwardToUser('mention:read', userId, {
      mentionIds: payload.mentionIds,
    });
  };

  const onEventReminder = (payload: EventReminderPayload) => {
    if (!payload || payload._origin === 'redis') return;
    const userId = Number(payload.userId);
    if (!Number.isInteger(userId) || userId <= 0) return;
    forwardToUser('event:reminder', userId, {
      eventId: payload.eventId,
      eventTitle: payload.eventTitle,
      type: payload.type,
      eventStart: payload.eventStart,
      timestamp: payload.timestamp,
    });
  };

  const forwardLifecycleEvent =
    (sseEvent: string) => (payload: EventLifecyclePayload) => {
      if (!payload || payload._origin === 'redis') return;
      const userId = Number(payload.userId);
      if (!Number.isInteger(userId) || userId <= 0) return;
      forwardToUser(sseEvent, userId, {
        eventId: payload.eventId,
        eventTitle: payload.eventTitle,
        timestamp: payload.timestamp,
      });
    };

  const onWaitlistPromoted = safe(
    forwardLifecycleEvent('event:waitlist-promoted')
  );
  const onEventCancelled = safe(forwardLifecycleEvent('event:cancelled'));

  const boundMentionCreated = safe(onMentionCreated);
  const boundMentionRead = safe(onMentionRead);
  const boundEventReminder = safe(onEventReminder);
  bus.on(BUS_EVENTS.MENTION_CREATED, boundMentionCreated);
  bus.on(BUS_EVENTS.MENTION_READ, boundMentionRead);
  bus.on(BUS_EVENTS.EVENT_REMINDER, boundEventReminder);
  bus.on(BUS_EVENTS.WAITLIST_PROMOTED, onWaitlistPromoted);
  bus.on(BUS_EVENTS.EVENT_CANCELLED, onEventCancelled);

  return {
    dispose: () => {
      bus.off(BUS_EVENTS.MENTION_CREATED, boundMentionCreated);
      bus.off(BUS_EVENTS.MENTION_READ, boundMentionRead);
      bus.off(BUS_EVENTS.EVENT_REMINDER, boundEventReminder);
      bus.off(BUS_EVENTS.WAITLIST_PROMOTED, onWaitlistPromoted);
      bus.off(BUS_EVENTS.EVENT_CANCELLED, onEventCancelled);
    },
  };
};
