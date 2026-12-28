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
export const createBusBridge = ({
  manager,
  bus = getBus(),
  redisBridge = null,
}: BusBridgeOptions): BusBridge => {
  const forwardToUser = (event: string, userId: number, data: unknown) => {
    manager.sendToUser(userId, event, data);
    redisBridge?.publish(event, { type: 'user', userId }, data);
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

  const onWaitlistPromoted = forwardLifecycleEvent('event:waitlist-promoted');
  const onEventCancelled = forwardLifecycleEvent('event:cancelled');

  bus.on(BUS_EVENTS.MENTION_CREATED, onMentionCreated);
  bus.on(BUS_EVENTS.MENTION_READ, onMentionRead);
  bus.on(BUS_EVENTS.EVENT_REMINDER, onEventReminder);
  bus.on(BUS_EVENTS.WAITLIST_PROMOTED, onWaitlistPromoted);
  bus.on(BUS_EVENTS.EVENT_CANCELLED, onEventCancelled);

  return {
    dispose: () => {
      bus.off(BUS_EVENTS.MENTION_CREATED, onMentionCreated);
      bus.off(BUS_EVENTS.MENTION_READ, onMentionRead);
      bus.off(BUS_EVENTS.EVENT_REMINDER, onEventReminder);
      bus.off(BUS_EVENTS.WAITLIST_PROMOTED, onWaitlistPromoted);
      bus.off(BUS_EVENTS.EVENT_CANCELLED, onEventCancelled);
    },
  };
};
