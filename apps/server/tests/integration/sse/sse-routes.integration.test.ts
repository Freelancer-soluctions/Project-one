import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import app from '../../../src/app.js';
import bus, { BUS_EVENTS } from '../../../src/common/notificationBus.js';
import { initializeSseBridges, shutdownSse } from '../../../src/sse/index.js';

process.env['SECRETKEY'] = process.env['SECRETKEY'] || 'test-secret';

const accessToken = (userId: number): string =>
  jwt.sign({ id: userId }, process.env['SECRETKEY'] as string, {
    algorithm: 'HS256',
    issuer: 'mi-api',
    audience: 'mi-front',
    expiresIn: '5m',
  });

describe('SSE routes – ticket + stream (Integration)', () => {
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    await initializeSseBridges();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => resolve());
    });
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    await shutdownSse();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('rejects ticket requests without authentication', async () => {
    const res = await request(app).get('/api/v1/sse/ticket');
    expect(res.status).toBe(401);
  });

  it('issues a short-lived ticket for an authenticated user', async () => {
    const res = await request(app)
      .get('/api/v1/sse/ticket')
      .set('Authorization', `Bearer ${accessToken(7)}`);

    expect(res.status).toBe(200);
    expect(typeof res.body.data.ticket).toBe('string');
    expect(res.body.data.expiresInSeconds).toBeGreaterThan(0);
  });

  it('rejects subscribe without ticket or with a bad channel', async () => {
    const missing = await request(app).get('/api/v1/sse/subscribe');
    expect(missing.status).toBe(401);

    const ticketRes = await request(app)
      .get('/api/v1/sse/ticket')
      .set('Authorization', `Bearer ${accessToken(7)}`);
    const ticket = ticketRes.body.data.ticket as string;

    const forbidden = await request(app)
      .get('/api/v1/sse/subscribe')
      .query({ ticket, channels: 'user:999' });
    expect(forbidden.status).toBe(403);
  });

  it('streams connected event and forwarded bus notifications', async () => {
    const ticketRes = await request(app)
      .get('/api/v1/sse/ticket')
      .set('Authorization', `Bearer ${accessToken(7)}`);
    const ticket = ticketRes.body.data.ticket as string;

    const controller = new AbortController();
    const response = await fetch(
      `${baseUrl}/api/v1/sse/subscribe?ticket=${encodeURIComponent(ticket)}`,
      { signal: controller.signal }
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/event-stream');

    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    let text = '';

    while (!text.includes('event: connected')) {
      const chunk = await reader.read();
      text += decoder.decode(chunk.value, { stream: true });
    }
    expect(text).not.toMatch(/(^|\n)id: 0\n/);
    expect(text).toContain('user:7');

    bus.emit(BUS_EVENTS.MENTION_CREATED, {
      noteId: 3,
      noteTitle: 'Nota de prueba',
      mentionedByUserId: 1,
      mentionedUserId: 7,
      excerpt: 'hola',
    });

    let eventText = '';
    while (!eventText.includes('event: mention:new')) {
      const chunk = await reader.read();
      eventText += decoder.decode(chunk.value, { stream: true });
    }
    expect(eventText).toContain('"noteId":3');
    expect(eventText).toContain('"noteTitle":"Nota de prueba"');

    controller.abort();
  });
});
