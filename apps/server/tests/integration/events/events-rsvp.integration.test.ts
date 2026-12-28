import { describe, it, expect, vi, afterEach } from 'vitest';

const { adminToken, userToken } = vi.hoisted(() => ({
  adminToken: 'mock-admin-token',
  userToken: 'mock-user-token',
}));

vi.mock('../../../src/utils/prisma/prisma-query.js', async () => {
  const h = await import('./rsvp-middleware-mock.js');
  return h.buildDecryptMock();
});

vi.mock('../../../src/middleware/index.js', async () => {
  const h = await import('./rsvp-middleware-mock.js');
  return h.buildRsvpMiddlewareMock({ adminToken, userToken });
});

vi.mock('../../../src/middleware/verifyCsrf.js', async () => {
  const h = await import('./rsvp-middleware-mock.js');
  return h.buildCsrfMock();
});

import request from 'supertest';
import app from '../../../src/app.js';
import { prisma } from '../../../src/config/db.js';
import { getZonedParts } from '../../../src/modules/events/businessTimeZone.js';
import { cleanupRsvpEvents, createRsvpEvent } from './rsvp-middleware-mock.js';

const createdIds: number[] = [];

const registerAs = (eventId: number, token: string) =>
  request(app)
    .post(`/api/v1/events/${eventId}/register`)
    .set('Authorization', `Bearer ${token}`);

const cancelAs = (eventId: number, token: string) =>
  request(app)
    .delete(`/api/v1/events/${eventId}/register`)
    .set('Authorization', `Bearer ${token}`);

const patchEventAs = (eventId: number, token: string, body: object) =>
  request(app)
    .patch(`/api/v1/events/${eventId}`)
    .set('Authorization', `Bearer ${token}`)
    .send(body);

const pickSafeBusinessTz = (now: Date) => {
  const candidates = [
    'UTC',
    'America/New_York',
    'America/Los_Angeles',
    'Europe/Madrid',
    'Asia/Tokyo',
    'Australia/Sydney',
  ];
  for (const zone of candidates) {
    const { hour } = getZonedParts(now, zone);
    if (hour >= 1 && hour <= 20) return zone;
  }
  return 'UTC';
};

describe('Events RSVP – Integration', () => {
  afterEach(async () => {
    await cleanupRsvpEvents(createdIds);
  });

  it('registers to a same-day event whose start time is still in the future (RN-RSVP-001)', async () => {
    const now = new Date();
    const zone = pickSafeBusinessTz(now);
    const originalTz = process.env['BUSINESS_TIMEZONE'];
    process.env['BUSINESS_TIMEZONE'] = zone;

    try {
      const local = getZonedParts(now, zone);
      const startHour = local.hour + 1;
      const eventDate = new Date(
        Date.UTC(local.year, local.month - 1, local.day)
      );
      const startTime = new Date(Date.UTC(1970, 0, 1, startHour, 0));
      const endTime = new Date(Date.UTC(1970, 0, 1, startHour + 1, 0));
      const event = await createRsvpEvent(createdIds, {
        eventDate,
        startTime,
        endTime,
        capacity: 10,
      });

      const res = await registerAs(event.id, userToken);

      expect(res.status).toBe(201);
      expect(res.body.data.status).toBe('CONFIRMED');
      const attendee = await prisma.attendees.findFirst({
        where: { eventId: event.id, userId: 2 },
      });
      expect(attendee?.status).toBe('CONFIRMED');
    } finally {
      if (originalTz === undefined) {
        delete process.env['BUSINESS_TIMEZONE'];
      } else {
        process.env['BUSINESS_TIMEZONE'] = originalTz;
      }
    }
  });

  it('rejects registration for a past event (RN-RSVP-002)', async () => {
    const event = await createRsvpEvent(createdIds, {
      eventDate: new Date('2020-01-01T00:00:00.000Z'),
      startTime: new Date('1970-01-01T10:00:00.000Z'),
      endTime: new Date('1970-01-01T11:00:00.000Z'),
    });

    const res = await registerAs(event.id, userToken);

    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Cannot register for past events');
    const attendees = await prisma.attendees.findMany({
      where: { eventId: event.id },
    });
    expect(attendees).toHaveLength(0);
  });

  it('blocks registration on a soft-deleted event (RN-RSVP-009)', async () => {
    const event = await createRsvpEvent(createdIds, {
      deletedAt: new Date(),
      deletedBy: 1,
    });

    const res = await registerAs(event.id, userToken);

    expect(res.status).toBe(404);
    expect(res.body.message).toBe('Event not found');
    const attendees = await prisma.attendees.findMany({
      where: { eventId: event.id },
    });
    expect(attendees).toHaveLength(0);
  });

  it('is idempotent per (eventId, userId) (RN-RSVP-005)', async () => {
    const event = await createRsvpEvent(createdIds, { capacity: 10 });

    const first = await registerAs(event.id, userToken);
    const second = await registerAs(event.id, userToken);

    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(second.body.data.id).toBe(first.body.data.id);

    const attendees = await prisma.attendees.findMany({
      where: { eventId: event.id },
    });
    expect(attendees).toHaveLength(1);
    const updated = await prisma.events.findUnique({
      where: { id: event.id },
    });
    expect(updated?.attendeeCount).toBe(1);
    const logs = await prisma.registration_log.findMany({
      where: { eventId: event.id },
    });
    expect(logs).toHaveLength(1);
  });

  it('cancelling a CONFIRMED registration promotes the waitlisted attendee FIFO (RN-RSVP-004)', async () => {
    const event = await createRsvpEvent(createdIds, {
      capacity: 1,
      attendeeCount: 0,
    });

    const confirmed = await registerAs(event.id, adminToken);
    expect(confirmed.body.data.status).toBe('CONFIRMED');
    const waitlisted = await registerAs(event.id, userToken);
    expect(waitlisted.body.data.status).toBe('WAITLIST');

    const cancelRes = await cancelAs(event.id, adminToken);
    expect(cancelRes.status).toBe(200);

    const promoted = await prisma.attendees.findUnique({
      where: { id: waitlisted.body.data.id },
    });
    expect(promoted?.status).toBe('CONFIRMED');

    const updated = await prisma.events.findUnique({
      where: { id: event.id },
    });
    expect(updated?.attendeeCount).toBe(1);

    const logs = await prisma.registration_log.findMany({
      where: { eventId: event.id },
      orderBy: { id: 'asc' },
    });
    expect(logs.map((l) => l.newStatus)).toEqual([
      'CONFIRMED',
      'WAITLIST',
      'CANCELLED',
      'CONFIRMED',
    ]);
    const promotion = logs[logs.length - 1]!;
    expect(promotion.previousStatus).toBe('WAITLIST');
    expect(promotion.changedBy).toBeNull();
  });

  it('increasing capacity promotes waitlisted attendees FIFO (RN-RSVP-004b)', async () => {
    const event = await createRsvpEvent(createdIds, {
      capacity: 1,
      attendeeCount: 0,
    });

    await registerAs(event.id, adminToken); // CONFIRMED
    const waitlisted = await registerAs(event.id, userToken); // WAITLIST

    const patchRes = await patchEventAs(event.id, adminToken, { capacity: 2 });

    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.message).toBe('Item updated successfully');

    const promoted = await prisma.attendees.findUnique({
      where: { id: waitlisted.body.data.id },
    });
    expect(promoted?.status).toBe('CONFIRMED');
    const updated = await prisma.events.findUnique({
      where: { id: event.id },
    });
    expect(updated?.attendeeCount).toBe(2);
    expect(updated?.capacity).toBe(2);
  });

  it('rejects a capacity update below current attendeeCount (RN-EVT-013)', async () => {
    const event = await createRsvpEvent(createdIds, {
      capacity: 0, // unlimited
      attendeeCount: 0,
    });
    await registerAs(event.id, adminToken);
    await registerAs(event.id, userToken);

    const patchRes = await patchEventAs(event.id, adminToken, { capacity: 1 });

    expect(patchRes.status).toBe(400);
    expect(patchRes.body.message).toBe(
      'capacity cannot be lower than current attendeeCount'
    );
    const unchanged = await prisma.events.findUnique({
      where: { id: event.id },
    });
    expect(unchanged?.capacity).toBe(0);
  });

  it('admin can list attendees and change a status, both audited (RN-RSVP-006 / 8.2 admin lifecycle)', async () => {
    const event = await createRsvpEvent(createdIds, { capacity: 5 });
    const registration = await registerAs(event.id, userToken);
    expect(registration.status).toBe(201);

    const listRes = await request(app)
      .get(`/api/v1/events/${event.id}/attendees`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.data).toHaveLength(1);
    const attendee = listRes.body.data.data[0];
    expect(attendee.status).toBe('CONFIRMED');

    const patchRes = await request(app)
      .patch(`/api/v1/events/${event.id}/attendees/${attendee.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'CANCELLED' });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.status).toBe('CANCELLED');

    const logs = await prisma.registration_log.findMany({
      where: { eventId: event.id },
      orderBy: { id: 'asc' },
    });
    const lastLog = logs[logs.length - 1]!;
    expect(lastLog.previousStatus).toBe('CONFIRMED');
    expect(lastLog.newStatus).toBe('CANCELLED');
    expect(lastLog.changedBy).toBe(1);
  });

  it('attendee listing returns 404 for a non-existent event', async () => {
    const res = await request(app)
      .get('/api/v1/events/99999999/attendees')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(404);
  });

  it('admin cannot update an attendee through another event path (404)', async () => {
    const eventA = await createRsvpEvent(createdIds, { capacity: 5 });
    const eventB = await createRsvpEvent(createdIds, { capacity: 5 });
    const reg = await registerAs(eventA.id, userToken);
    expect(reg.status).toBe(201);

    const res = await request(app)
      .patch(
        `/api/v1/events/${eventB.id}/attendees/${reg.body.data.id as number}`
      )
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'CANCELLED' });
    expect(res.status).toBe(404);
  });
});
