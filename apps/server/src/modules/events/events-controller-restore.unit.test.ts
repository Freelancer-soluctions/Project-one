import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('./service.js', () => ({
  restoreEventById: vi.fn(),
}));

import * as eventService from './service.js';
import { restoreEventById } from './controller.js';

const mockedService = vi.mocked(eventService);

const makeRes = () => {
  const res = {
    statusCode: 0,
    body: undefined as unknown,
    status: vi.fn(function (code: number) {
      res.statusCode = code;
      return res;
    }),
    json: vi.fn(function (body: unknown) {
      res.body = body;
      return res;
    }),
  };
  return res;
};

describe('Events Controller – restoreEventById', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('restores an event passing the authenticated userId and returns 200', async () => {
    mockedService.restoreEventById.mockResolvedValue({
      id: 5,
      deletedAt: null,
      deletedBy: null,
    } as never);
    const req = { params: { id: '5' }, userId: 7 };
    const res = makeRes();
    const next = vi.fn();

    restoreEventById(req as never, res as never, next as never);

    await vi.waitFor(() => expect(res.status).toHaveBeenCalled());

    expect(mockedService.restoreEventById).toHaveBeenCalledWith(5, 7);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(next).not.toHaveBeenCalled();
  });

  it('returns 404 when the event does not exist', async () => {
    mockedService.restoreEventById.mockResolvedValue(null);
    const req = { params: { id: '999' }, userId: 7 };
    const res = makeRes();
    const next = vi.fn();

    restoreEventById(req as never, res as never, next as never);

    await vi.waitFor(() => expect(res.status).toHaveBeenCalled());

    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Event not found' })
    );
    expect(next).not.toHaveBeenCalled();
  });
});
