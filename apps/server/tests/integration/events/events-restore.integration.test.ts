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

describe('Events Restore & PATCH regression – Integration', () => {
  afterEach(async () => {
    await cleanupRsvpEvents(createdIds);
  });

  it('POST /events/:id/restore clears audit fields and lists the event again (RN-EVT-004 / RN-EVT-012)', async () => {
    const event = await createRsvpEvent(createdIds, {
      title: 'Restore Integration Event',
    });

    const deleteRes = await request(app)
      .delete(`/api/v1/events/${event.id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(deleteRes.status).toBe(200);

    const deleted = await prisma.events.findUnique({
      where: { id: event.id },
    });
    expect(deleted?.deletedAt).not.toBeNull();

    const listBefore = await request(app)
      .get('/api/v1/events?searchQuery=Restore Integration Event')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(listBefore.status).toBe(200);
    expect(
      listBefore.body.data.data.some((e: { id: number }) => e.id === event.id)
    ).toBe(false);

    const restoreRes = await request(app)
      .post(`/api/v1/events/${event.id}/restore`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(restoreRes.status).toBe(200);
    expect(restoreRes.body.data.deletedAt).toBeNull();
    expect(restoreRes.body.data.deletedBy).toBeNull();

    const restored = await prisma.events.findUnique({
      where: { id: event.id },
    });
    expect(restored?.deletedAt).toBeNull();
    expect(restored?.deletedBy).toBeNull();
    expect(restored?.updatedBy).toBe(1);

    const listAfter = await request(app)
      .get('/api/v1/events?searchQuery=Restore Integration Event')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(listAfter.status).toBe(200);
    expect(
      listAfter.body.data.data.some((e: { id: number }) => e.id === event.id)
    ).toBe(true);
  });

  it('POST /events/:id/restore returns 404 for a non-existent event', async () => {
    const res = await request(app)
      .post('/api/v1/events/999999/restore')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(404);
    expect(res.body.message).toBe('Event not found');
  });

  it('PATCH /events/:id persists a new event type (RN-EVT-010 regression)', async () => {
    const event = await createRsvpEvent(createdIds, { eventTypeId: 1 });

    const res = await request(app)
      .patch(`/api/v1/events/${event.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ type: 2 });

    expect(res.status).toBe(200);
    expect(res.body.data.message).toBe('Item updated successfully');

    const updated = await prisma.events.findUnique({
      where: { id: event.id },
    });
    expect(updated?.eventTypeId).toBe(2);
  });
});
