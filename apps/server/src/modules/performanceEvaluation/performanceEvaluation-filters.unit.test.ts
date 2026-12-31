import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('./dao.js', () => ({
  getAllPerformanceEvaluations: vi.fn(),
  createPerformanceEvaluation: vi.fn(),
  deletePerformanceEvaluationById: vi.fn(),
  patchPerformanceEvaluationById: vi.fn(),
}));

import { getAllPerformanceEvaluations as getAllPerformanceEvaluationsDao } from './dao.js';
import { getAllPerformanceEvaluations } from './service.js';
import { performanceEvaluationFiltersSchema } from './schemas/performanceEvaluation.joi.js';
import type { PerformanceEvaluationDaoFilters } from './types.js';

const mockedDao = vi.mocked(getAllPerformanceEvaluationsDao);

describe('performanceEvaluation service – date filter mapping (unit)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedDao.mockResolvedValue({ dataList: [], total: 0 } as never);
  });

  it('maps fromDate/toDate to the dao startDate/endDate filters', async () => {
    await getAllPerformanceEvaluations({
      fromDate: '2026-01-01',
      toDate: '2026-01-31',
      page: 1,
      limit: 20,
    });

    expect(mockedDao).toHaveBeenCalledOnce();
    const [filters, take, skip] = mockedDao.mock.calls[0]!;
    const daoFilters = filters as PerformanceEvaluationDaoFilters;

    expect(daoFilters).toEqual({
      startDate: '2026-01-01',
      endDate: '2026-01-31',
    });
    expect(take).toBe(20);
    expect(skip).toBe(0);
  });

  it('maps a single fromDate and omits endDate', async () => {
    await getAllPerformanceEvaluations({
      fromDate: '2026-02-01',
      page: 1,
      limit: 10,
    });

    const [filters] = mockedDao.mock.calls[0]!;
    const daoFilters = filters as PerformanceEvaluationDaoFilters;

    expect(daoFilters.startDate).toBe('2026-02-01');
    expect(daoFilters).not.toHaveProperty('endDate');
  });

  it('maps a single toDate and omits startDate', async () => {
    await getAllPerformanceEvaluations({
      toDate: '2026-03-31',
      page: 1,
      limit: 10,
    });

    const [filters] = mockedDao.mock.calls[0]!;
    const daoFilters = filters as PerformanceEvaluationDaoFilters;

    expect(daoFilters.endDate).toBe('2026-03-31');
    expect(daoFilters).not.toHaveProperty('startDate');
  });

  it('keeps startDate/endDate when already provided and forwards employeeId', async () => {
    await getAllPerformanceEvaluations({
      employeeId: 7,
      startDate: '2026-01-01',
      endDate: '2026-01-31',
      page: 2,
      limit: 5,
    });

    const [filters, take, skip] = mockedDao.mock.calls[0]!;

    expect(filters).toMatchObject({
      employeeId: 7,
      startDate: '2026-01-01',
      endDate: '2026-01-31',
    });
    expect(take).toBe(5);
    expect(skip).toBe(5);
  });

  it('does not forward pagination or unknown fields to the dao', async () => {
    await getAllPerformanceEvaluations({
      fromDate: '2026-01-01',
      page: 1,
      limit: 10,
      period: '2026-Q1',
    });

    const [filters] = mockedDao.mock.calls[0]!;
    const daoFilters = filters as PerformanceEvaluationDaoFilters;

    expect(daoFilters).not.toHaveProperty('page');
    expect(daoFilters).not.toHaveProperty('limit');
    expect(daoFilters).not.toHaveProperty('period');
  });
});

describe('performanceEvaluation filters schema – fromDate/toDate (unit)', () => {
  it('accepts ISO date ranges in fromDate/toDate', () => {
    const { error, value } = performanceEvaluationFiltersSchema.validate({
      fromDate: '2026-01-01',
      toDate: '2026-01-31',
      page: 1,
      limit: 20,
    });

    expect(error).toBeUndefined();
    expect(value.fromDate).toBeInstanceOf(Date);
    expect(value.toDate).toBeInstanceOf(Date);
  });

  it('rejects a non-date fromDate', () => {
    const { error } = performanceEvaluationFiltersSchema.validate({
      fromDate: 'not-a-date',
    });

    expect(error).toBeDefined();
  });
});
