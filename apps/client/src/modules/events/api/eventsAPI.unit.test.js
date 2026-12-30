import { describe, it, expect, vi } from 'vitest';

// Breaks the config/axios <-> redux/store import cycle under Vitest.
vi.mock('@/config/axios', () => ({
  axiosPrivateBaseQuery: () => async () => ({ data: {} }),
}));

import { buildEventsQueryParams } from '@/api/eventsAPI';

describe('eventsAPI – buildEventsQueryParams (Unit)', () => {
  it('maps search to searchQuery and keeps pagination', () => {
    expect(
      buildEventsQueryParams({ page: 2, limit: 20, search: 'charla' })
    ).toEqual({
      page: 2,
      limit: 20,
      searchQuery: 'charla',
    });
  });

  it('includes all supported filters when provided', () => {
    expect(
      buildEventsQueryParams({
        page: 1,
        limit: 10,
        type: '2',
        dateFrom: '2026-01-01',
        dateTo: '2026-01-31',
        speaker: 'Ana',
        status: 'upcoming',
        modality: 'ONLINE',
      })
    ).toEqual({
      page: 1,
      limit: 10,
      type: 2,
      dateFrom: '2026-01-01',
      dateTo: '2026-01-31',
      speaker: 'Ana',
      status: 'upcoming',
      modality: 'ONLINE',
    });
  });

  it('omits empty, "all" and undefined filter values', () => {
    expect(
      buildEventsQueryParams({
        page: 1,
        limit: 10,
        search: '',
        type: '',
        dateFrom: '',
        dateTo: '',
        speaker: '',
        status: 'all',
        modality: 'all',
      })
    ).toEqual({ page: 1, limit: 10 });
  });
});
