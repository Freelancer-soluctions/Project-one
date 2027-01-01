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
import { cleanupRsvpEvents, createRsvpEvent } from './rsvp-middleware-mock.js';

const createdIds: number[] = [];

describe('Events iCal export – Integration', () => {
  afterEach(async () => {
    await cleanupRsvpEvents(createdIds);
  });

  it('exports a single active event as .ics attachment', async () => {
    const event = await createRsvpEvent(createdIds, {
      title: 'Conferencia iCal',
      eventTypeId: 1,
    });

    const res = await request(app)
      .get(`/api/v1/events/${event.id}/ical`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/calendar');
    expect(res.headers['content-disposition']).toBe(
      `attachment; filename="event-${event.id}.ics"`
    );
    expect(res.text).toContain('BEGIN:VCALENDAR');
    expect(res.text).toContain(`UID:event-${event.id}@project-one`);
    expect(res.text).toContain('SUMMARY:Conferencia iCal');
    expect(res.text).not.toContain('BEGIN:VALARM');
  });

  it('returns 404 for a non-existent or soft-deleted event', async () => {
    const missing = await request(app)
      .get('/api/v1/events/999999/ical')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(missing.status).toBe(404);

    const deleted = await createRsvpEvent(createdIds, {
      deletedAt: new Date(),
      deletedBy: 1,
    });
    const res = await request(app)
      .get(`/api/v1/events/${deleted.id}/ical`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(404);
  });

  it('exports active events filtered by type code and excludes soft-deleted ones', async () => {
    const active = await createRsvpEvent(createdIds, {
      title: 'Activo C01',
      eventTypeId: 1,
    });
    const deleted = await createRsvpEvent(createdIds, {
      title: 'Borrado C01',
      eventTypeId: 1,
      deletedAt: new Date(),
      deletedBy: 1,
    });

    const res = await request(app)
      .get('/api/v1/events/export/ical')
      .query({ eventType: 'C01' })
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/calendar');
    expect(res.headers['content-disposition']).toBe(
      'attachment; filename="events.ics"'
    );
    expect(res.text).toContain(`UID:event-${active.id}@project-one`);
    expect(res.text).not.toContain(`UID:event-${deleted.id}@project-one`);
  });

  it('rejects unauthenticated requests', async () => {
    const res = await request(app).get('/api/v1/events/export/ical');
    expect(res.status).toBe(401);
  });
});
