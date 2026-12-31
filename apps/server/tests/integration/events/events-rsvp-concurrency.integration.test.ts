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
import { cleanupRsvpEvents, createRsvpEvent } from './rsvp-middleware-mock.js';

const createdIds: number[] = [];

describe('Events RSVP – Concurrency (Integration)', () => {
  afterEach(async () => {
    await cleanupRsvpEvents(createdIds);
  });

  it('last seat race: two concurrent registrations yield one CONFIRMED and one WAITLIST', async () => {
    const event = await createRsvpEvent(createdIds, {
      capacity: 1,
      attendeeCount: 0,
    });

    const results = await Promise.allSettled([
      request(app)
        .post(`/api/v1/events/${event.id}/register`)
        .set('Authorization', `Bearer ${adminToken}`),
      request(app)
        .post(`/api/v1/events/${event.id}/register`)
        .set('Authorization', `Bearer ${userToken}`),
    ]);

    const fulfilled = results.map((result) => {
      expect(result.status).toBe('fulfilled');
      if (result.status !== 'fulfilled') return null;
      expect(result.value.status).toBe(201);
      return result.value;
    });

    const statuses = fulfilled
      .map((res) => res?.body.data.status as string)
      .sort();
    expect(statuses).toEqual(['CONFIRMED', 'WAITLIST']);

    const attendees = await prisma.attendees.findMany({
      where: { eventId: event.id },
    });
    expect(attendees).toHaveLength(2);
    expect(attendees.filter((a) => a.status === 'CONFIRMED')).toHaveLength(1);
    expect(attendees.filter((a) => a.status === 'WAITLIST')).toHaveLength(1);

    const updated = await prisma.events.findUnique({
      where: { id: event.id },
    });
    expect(updated?.attendeeCount).toBe(1);
  });

  it('unlimited capacity (0) lets both concurrent registrations be CONFIRMED', async () => {
    const event = await createRsvpEvent(createdIds, {
      capacity: 0,
      attendeeCount: 0,
    });

    const results = await Promise.allSettled([
      request(app)
        .post(`/api/v1/events/${event.id}/register`)
        .set('Authorization', `Bearer ${adminToken}`),
      request(app)
        .post(`/api/v1/events/${event.id}/register`)
        .set('Authorization', `Bearer ${userToken}`),
    ]);

    const responses = results.map((result) => {
      expect(result.status).toBe('fulfilled');
      if (result.status !== 'fulfilled') {
        throw new Error('request failed');
      }
      return result.value;
    });
    for (const res of responses) {
      expect(res.status).toBe(201);
      expect(res.body.data.status).toBe('CONFIRMED');
    }

    const attendees = await prisma.attendees.findMany({
      where: { eventId: event.id },
    });
    expect(attendees).toHaveLength(2);
    expect(attendees.every((a) => a.status === 'CONFIRMED')).toBe(true);

    const updated = await prisma.events.findUnique({
      where: { id: event.id },
    });
    expect(updated?.attendeeCount).toBe(2);
  });

  it('concurrent cancel of the same attendee decrements once and audits once', async () => {
    const event = await createRsvpEvent(createdIds, {
      capacity: 5,
      attendeeCount: 0,
    });
    const reg = await request(app)
      .post(`/api/v1/events/${event.id}/register`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(reg.status).toBe(201);

    const [first, second] = await Promise.all([
      request(app)
        .delete(`/api/v1/events/${event.id}/register`)
        .set('Authorization', `Bearer ${adminToken}`),
      request(app)
        .delete(`/api/v1/events/${event.id}/register`)
        .set('Authorization', `Bearer ${adminToken}`),
    ]);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(second.body.data.status).toBe('CANCELLED');

    const updated = await prisma.events.findUnique({
      where: { id: event.id },
    });
    expect(updated?.attendeeCount).toBe(0);
    const cancelLogs = await prisma.registration_log.findMany({
      where: { eventId: event.id, newStatus: 'CANCELLED' },
    });
    expect(cancelLogs).toHaveLength(1);
  });

  it('concurrent admin promotions to CONFIRMED respect capacity (one succeeds, one 409)', async () => {
    const event = await createRsvpEvent(createdIds, {
      capacity: 1,
      attendeeCount: 0,
    });
    const [a1, a2] = await Promise.all([
      prisma.attendees.create({
        data: { eventId: event.id, userId: 1, status: 'WAITLIST' },
      }),
      prisma.attendees.create({
        data: { eventId: event.id, userId: 2, status: 'WAITLIST' },
      }),
    ]);

    const promote = (attendeeId: number) =>
      request(app)
        .patch(`/api/v1/events/${event.id}/attendees/${attendeeId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'CONFIRMED' });

    const [first, second] = await Promise.all([promote(a1.id), promote(a2.id)]);
    const statuses = [first.status, second.status].sort();
    expect(statuses).toEqual([200, 409]);

    const updated = await prisma.events.findUnique({
      where: { id: event.id },
    });
    expect(updated?.attendeeCount).toBe(1);
    const confirmed = await prisma.attendees.count({
      where: { eventId: event.id, status: 'CONFIRMED' },
    });
    expect(confirmed).toBe(1);
  });
});
