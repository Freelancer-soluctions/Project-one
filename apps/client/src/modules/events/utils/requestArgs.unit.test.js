import { describe, expect, it } from 'vitest';

import { buildEventsRequestArgs } from './requestArgs';

describe('buildEventsRequestArgs', () => {
  it('sin filtros solo envía page, limit y search', () => {
    expect(
      buildEventsRequestArgs({ page: 1, limit: 20, search: '', filters: {} })
    ).toEqual({ page: 1, limit: 20, search: '' });
  });

  it('descarta sentinels "all" y convierte type a número', () => {
    const args = buildEventsRequestArgs({
      page: 2,
      limit: 20,
      search: 'ai',
      filters: { type: '3', status: 'all', modality: 'all' },
    });

    expect(args).toEqual({ page: 2, limit: 20, search: 'ai', type: 3 });
  });

  it('descarta type "all" y valores no numéricos', () => {
    const args = buildEventsRequestArgs({
      page: 1,
      limit: 20,
      search: '',
      filters: { type: 'all' },
    });

    expect(args).not.toHaveProperty('type');
  });

  it('incluye fechas, speaker, status y modality cuando tienen valor', () => {
    const args = buildEventsRequestArgs({
      page: 1,
      limit: 20,
      search: '',
      filters: {
        dateFrom: '2026-01-01',
        dateTo: '2026-02-01',
        speaker: 'Ana',
        status: 'open',
        modality: 'online',
      },
    });

    expect(args).toMatchObject({
      dateFrom: '2026-01-01',
      dateTo: '2026-02-01',
      speaker: 'Ana',
      status: 'open',
      modality: 'online',
    });
  });
});
