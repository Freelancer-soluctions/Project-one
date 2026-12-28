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
});
