import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('./service.js', () => ({
  deleteEventById: vi.fn(),
}));

import * as eventService from './service.js';
import { deleteEventById } from './controller.js';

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

describe('Events Controller – deleteEventById', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('409 already-deleted sends a single response and does not fall through to 200', async () => {
    mockedService.deleteEventById.mockResolvedValue({
      status: 409,
      message: 'Event already deleted',
    });
    const req = { params: { id: '1' }, userId: 1 };
    const res = makeRes();
    const next = vi.fn();

    deleteEventById(req as never, res as never, next as never);

    await vi.waitFor(() => expect(res.status).toHaveBeenCalled());

    expect(res.status).toHaveBeenCalledTimes(1);
    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(next).not.toHaveBeenCalled();
  });

  it('200 deleted sends one 200 success response', async () => {
    mockedService.deleteEventById.mockResolvedValue({
      status: 200,
      event: { id: 1 },
    } as never);
    const req = { params: { id: '1' }, userId: 1 };
    const res = makeRes();
    const next = vi.fn();

    deleteEventById(req as never, res as never, next as never);

    await vi.waitFor(() => expect(res.status).toHaveBeenCalled());

    expect(res.status).toHaveBeenCalledTimes(1);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(next).not.toHaveBeenCalled();
  });
});
