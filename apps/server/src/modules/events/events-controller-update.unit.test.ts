import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('./service.js', () => ({
  updateEventById: vi.fn(),
}));

import * as eventService from './service.js';
import { updateEventById } from './controller.js';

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

describe('Events Controller – updateEventById', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('passes the authenticated userId to the service so updatedBy is persisted', async () => {
    mockedService.updateEventById.mockResolvedValue({ id: 5 } as never);
    const req = {
      params: { id: '5' },
      body: { title: 'New title' },
      userId: 7,
    };
    const res = makeRes();
    const next = vi.fn();

    updateEventById(req as never, res as never, next as never);

    await vi.waitFor(() => expect(res.status).toHaveBeenCalled());

    expect(mockedService.updateEventById).toHaveBeenCalledWith(
      5,
      { title: 'New title' },
      7
    );
    expect(res.status).toHaveBeenCalledWith(200);
    expect(next).not.toHaveBeenCalled();
  });
});
