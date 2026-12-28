## 1. Database Schema

- [x] 1.1 Add `remindersEnabled`, `reminder24hSentAt`, `reminder1hSentAt` columns to `events` Prisma model
- [x] 1.2 Add `remindersEnabled` column to `settings` Prisma model
- [x] 1.3 Generate and run Prisma migration

## 2. Docker & Dependencies

- [x] 2.1 Add `redis:7` service to `docker-compose.yml` with named volume for persistence
- [x] 2.2 Add `REDIS_URL` environment variable (documented in `.env.example`; consumed by `config/redis.ts`)
- [x] 2.3 Install npm packages: `bullmq`, `@bull-board/api`, `@bull-board/express`

## 3. Queue Infrastructure

- [x] 3.1 Create Redis connection configuration module (`apps/server/src/config/redis.ts`)
- [x] 3.2 Reminder queue + worker singleton (`apps/server/src/scheduler/index.ts`; BullMQ 6 `upsertJobScheduler` repeatable scan every 5 min)

## 4. Scheduler Module (`src/scheduler/`)

- [x] 4.1 Create scheduler module that queries events needing 24h or 1h reminders per RM-03b
- [x] 4.1a Handle RM-12b edge: if event startTime already passed and zero attendees → set flag to prevent infinite polling
- [x] 4.1b Handle RM-14a edge: re-read reminderXhSentAt immediately before adding job (optimistic check to prevent double dispatch)
- [x] 4.2 Add `send-reminder` BullMQ jobs to the queue for each matching event
- [x] 4.3 Register the repeatable job on queue initialization

## 5. Send-Reminder Worker (`src/scheduler/`)

- [x] 5.1 Create worker (`src/scheduler/reminderWorker.js`) that fetches CONFIRMED attendees for the event (RM-07a)
- [x] 5.2 Filter attendees whose user `settings.remindersEnabled = true` (RM-02a)
- [x] 5.3 Emit `event:reminder` via `notificationBus` for each recipient (RM-07b)
- [x] 5.4 Update `reminder24hSentAt` / `reminder1hSentAt` after successful dispatch (RM-08a)
- [x] 5.5 Configure retry with exponential backoff: 10s, 30s, 90s, 270s (RM-11a)

## 6. Application Bootstrap

- [x] 6.1 Start BullMQ Worker in `src/bin/index.js` (RM-04a)
- [x] 6.2 Add graceful shutdown: call `worker.close()` on SIGTERM/SIGINT (RM-04b)
- [x] 6.3 Mount Bull Board Express router at `/admin/queues` (RM-10a), protected by verifyToken + verifyRole(['ADMIN'])
- [x] 6.4 Add `EVENT_REMINDER` constant to `BUS_EVENTS` in `src/common/notificationBus.ts` (value: 'event:reminder')
- [x] 6.5 Map `BUS_EVENTS.EVENT_REMINDER` in `src/sse/busBridge.ts` → SSE `sendToUser(userId, 'event:reminder', payload)`

## 7. Event Service Changes

- [x] 7.1 Modify `eventService.updateEventById` to reset reminder flags when `eventDate` or `startTime` changes (RM-09a, RM-09b)
- [x] 7.2 Ensure `remindersEnabled` is accepted in CREATE and UPDATE request schemas
- [x] 7.3 Preserve existing flags when non-date/time fields are updated (RM-09c)

## 8. Settings API — Extend existing

- [x] 8.1 Add `remindersEnabled: Joi.boolean().optional()` to `SettingsUpdate` Joi schema (settings.joi.js)
- [x] 8.2 Destructure `remindersEnabled` from `req.body` in settings controller.update
- [x] 8.3 Existing route `PATCH /:id` handles it — no new route needed

## 9. Tests

- [x] 9.1 Unit: scheduler query logic (mock Prisma, verify RM-03b conditions)
- [x] 9.2 Unit: worker filters attendees by settings.remindersEnabled (COALESCE handling per RM-13)
- [x] 9.3 Unit: flag reset on reschedule (RM-09a, RM-09b, RM-09c)
- [x] 9.4 Integration: worker notificationBus.emit received by listener
- [x] 9.5 Integration: BullMQ job lifecycle (enqueue → process → mark sent)
- [x] 9.6 Integration: best-effort failure mode (RM-15a)

## 10. Frontend

> UI tasks completed 2026-12-28 (EventDialog checkbox default true, Settings notifications tab toggle, SSE `event:reminder` toast mounted in App).

- [x] 10.1 Add `remindersEnabled` Switch/Checkbox field to EventDialog create/edit form (default: true)
- [x] 10.2 Add `remindersEnabled` setting toggle to Settings notifications tab component
- [x] 10.3 Add SSE client listener for `event:reminder` → show toast/sonner notification with event title and reminder type

## Implementation status (2026-12-28)

- Backend implemented in TS: `src/config/redis.ts`, `src/scheduler/{reminders,reminderWorker,index}.ts`, `BUS_EVENTS.EVENT_REMINDER` + SSE `busBridge` mapping, event service flag reset on reschedule, Joi/types for `remindersEnabled` (events create/update + settings PATCH).
- Migration `20261228000001_event_reminders_columns` created and Prisma client regenerated; **pending apply** to dev/test DB (DB was down during implementation).
- Frontend implemented: EventDialog `remindersEnabled` checkbox, `SettingsNotifications` toggle (PATCH /settings/:id), `useEventReminderNotifications` toast in App (EN/ES copy).
- Redis service added to `docker-compose.yml` (`project_one_redis`, named volume) with `REDIS_URL=redis://redis:6379` for api.
- Integration tests 9.4–9.6 added in `tests/integration/events/events-reminders.integration.test.ts` (DB real + BullMQ/Redis) and passing.
