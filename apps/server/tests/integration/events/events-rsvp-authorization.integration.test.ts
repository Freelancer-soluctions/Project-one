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

describe('Events RSVP – Authorization (Integration, 8.3)', () => {
  afterEach(async () => {
    await cleanupRsvpEvents(createdIds);
  });

  it('rejects unauthenticated requests with 401', async () => {
    const event = await createRsvpEvent(createdIds);

    const registerRes = await request(app).post(
      `/api/v1/events/${event.id}/register`
    );
    const cancelRes = await request(app).delete(
      `/api/v1/events/${event.id}/register`
    );
    const listRes = await request(app).get(
      `/api/v1/events/${event.id}/attendees`
    );
    const restoreRes = await request(app).post(
      `/api/v1/events/${event.id}/restore`
    );

    expect(registerRes.status).toBe(401);
    expect(cancelRes.status).toBe(401);
    expect(listRes.status).toBe(401);
    expect(restoreRes.status).toBe(401);
  });

  it('forbids a USER without permissions from admin RSVP and restore endpoints (403)', async () => {
    const event = await createRsvpEvent(createdIds);

    const registration = await request(app)
      .post(`/api/v1/events/${event.id}/register`)
      .set('Authorization', `Bearer ${userToken}`);
    expect(registration.status).toBe(201);
    const attendeeId = registration.body.data.id as number;

    const listRes = await request(app)
      .get(`/api/v1/events/${event.id}/attendees`)
      .set('Authorization', `Bearer ${userToken}`);
    expect(listRes.status).toBe(403);

    const patchRes = await request(app)
      .patch(`/api/v1/events/${event.id}/attendees/${attendeeId}`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ status: 'CANCELLED' });
    expect(patchRes.status).toBe(403);

    const restoreRes = await request(app)
      .post(`/api/v1/events/${event.id}/restore`)
      .set('Authorization', `Bearer ${userToken}`);
    expect(restoreRes.status).toBe(403);
  });

  it('USER always registers/cancels for themselves; a body userId is ignored (RN-RSVP-008)', async () => {
    const event = await createRsvpEvent(createdIds, { capacity: 5 });

    const registerRes = await request(app)
      .post(`/api/v1/events/${event.id}/register`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ userId: 1 });

    expect(registerRes.status).toBe(201);
    expect(registerRes.body.data.userId).toBe(2);

    const attendee = await prisma.attendees.findUnique({
      where: { id: registerRes.body.data.id },
    });
    expect(attendee?.userId).toBe(2);

    const cancelRes = await request(app)
      .delete(`/api/v1/events/${event.id}/register`)
      .set('Authorization', `Bearer ${userToken}`);
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.status).toBe('CANCELLED');

    const secondCancel = await request(app)
      .delete(`/api/v1/events/${event.id}/register`)
      .set('Authorization', `Bearer ${userToken}`);
    expect(secondCancel.status).toBe(409);
    expect(secondCancel.body.message).toBe('Registration already cancelled');
  });
});
