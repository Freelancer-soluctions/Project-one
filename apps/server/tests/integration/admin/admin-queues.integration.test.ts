import { describe, it, expect, afterEach, vi } from 'vitest';
import request from 'supertest';
import app, { setAdminQueuesRouter } from '../../../src/app.js';

const originalUser = process.env['BULL_BOARD_USER'];
const originalPassword = process.env['BULL_BOARD_PASSWORD'];

describe('Bull Board mount (/admin/queues) – Integration', () => {
  afterEach(() => {
    setAdminQueuesRouter(null);
    if (originalUser === undefined) delete process.env['BULL_BOARD_USER'];
    else process.env['BULL_BOARD_USER'] = originalUser;
    if (originalPassword === undefined)
      delete process.env['BULL_BOARD_PASSWORD'];
    else process.env['BULL_BOARD_PASSWORD'] = originalPassword;
    vi.restoreAllMocks();
  });

  it('is not shadowed by the app 404 handler and rejects unauthenticated access with 401', async () => {
    process.env['BULL_BOARD_USER'] = 'admin';
    process.env['BULL_BOARD_PASSWORD'] = 'secret';
    setAdminQueuesRouter((_req, res) => {
      res.status(200).json({ ok: true });
    });

    const unauth = await request(app).get('/admin/queues');
    expect(unauth.status).toBe(401);

    const bad = await request(app)
      .get('/admin/queues')
      .set(
        'Authorization',
        'Basic ' + Buffer.from('admin:wrong').toString('base64')
      );
    expect(bad.status).toBe(401);

    const ok = await request(app)
      .get('/admin/queues')
      .set(
        'Authorization',
        'Basic ' + Buffer.from('admin:secret').toString('base64')
      );
    expect(ok.status).toBe(200);
    expect(ok.body).toEqual({ ok: true });
  });

  it('returns 404 when no Bull Board router is registered (Redis disabled)', async () => {
    const res = await request(app).get('/admin/queues');
    expect(res.status).toBe(404);
  });
});
