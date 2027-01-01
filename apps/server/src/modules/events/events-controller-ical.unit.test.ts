import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../config/db.js', () => ({
  prisma: {},
  Prisma: {},
}));

vi.mock('./exportService.js', () => ({
  exportEventIcal: vi.fn(),
  exportEventsIcal: vi.fn(),
}));

import * as exportService from './exportService.js';
import { exportEventIcal, exportEventsIcal } from './controller.js';

const mockedExport = vi.mocked(exportService);

const makeRes = () => {
  const headers: Record<string, string> = {};
  const res = {
    statusCode: 0,
    body: undefined as unknown,
    headers,
    setHeader: vi.fn((name: string, value: string) => {
      headers[name] = value;
    }),
    status: vi.fn(function (code: number) {
      res.statusCode = code;
      return res;
    }),
    json: vi.fn(function (body: unknown) {
      res.body = body;
      return res;
    }),
    send: vi.fn(function (body: unknown) {
      res.body = body;
      return res;
    }),
  };
  return res;
};

const ics = 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n';

describe('Events Controller – iCal export (Unit)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('sends the single event .ics with calendar headers', async () => {
    mockedExport.exportEventIcal.mockResolvedValue({
      filename: 'event-5.ics',
      content: ics,
    });
    const req = { params: { id: '5' } };
    const res = makeRes();
    const next = vi.fn();

    exportEventIcal(req as never, res as never, next as never);

    await vi.waitFor(() => expect(res.send).toHaveBeenCalled());
    expect(mockedExport.exportEventIcal).toHaveBeenCalledWith(5);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.headers['Content-Type']).toContain('text/calendar');
    expect(res.headers['Content-Disposition']).toContain(
      'attachment; filename="event-5.ics"'
    );
    expect(res.body).toBe(ics);
    expect(next).not.toHaveBeenCalled();
  });

  it('returns 404 JSON when the event does not exist', async () => {
    mockedExport.exportEventIcal.mockResolvedValue(null);
    const req = { params: { id: '999' } };
    const res = makeRes();
    const next = vi.fn();

    exportEventIcal(req as never, res as never, next as never);

    await vi.waitFor(() => expect(res.status).toHaveBeenCalled());
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Event not found' })
    );
    expect(next).not.toHaveBeenCalled();
  });

  it('sends the filtered list .ics attachment', async () => {
    mockedExport.exportEventsIcal.mockResolvedValue({
      filename: 'events.ics',
      content: ics,
    });
    const req = {
      safeQuery: {
        startDate: '2025-01-01T00:00:00.000Z',
        endDate: '2025-12-31T00:00:00.000Z',
        eventType: 'C01',
      },
    };
    const res = makeRes();

    exportEventsIcal(req as never, res as never, vi.fn() as never);

    await vi.waitFor(() => expect(res.send).toHaveBeenCalled());
    expect(mockedExport.exportEventsIcal).toHaveBeenCalledWith({
      startDate: '2025-01-01T00:00:00.000Z',
      endDate: '2025-12-31T00:00:00.000Z',
      eventType: 'C01',
    });
    expect(res.headers['Content-Disposition']).toBe(
      'attachment; filename="events.ics"'
    );
  });
});
