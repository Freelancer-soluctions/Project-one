import { describe, it, expect, beforeEach, vi } from 'vitest';
import { prisma } from '../../config/db.js';
import * as performanceEvaluationDao from './dao.js';

/**
 * Los filtros `fromDate`/`toDate` llegan desde Joi como fechas ISO a medianoche
 * UTC (`2026-01-31` → `2026-01-31T00:00:00.000Z`). Un `<=` directo excluía
 * todas las evaluaciones del último día. El dao normaliza `endDate` al final
 * del día UTC (23:59:59.999), tanto en el `$queryRaw` como en el `count`.
 */

vi.mock('../../config/db.js', async () => {
  const actual =
    await vi.importActual<typeof import('@prisma/client')>('@prisma/client');
  return {
    prisma: {
      $queryRaw: vi.fn(),
      performanceEvaluation: { count: vi.fn() },
    },
    Prisma: actual.Prisma,
  };
});

const mockedPrisma = vi.mocked(prisma, true);

/** Recoge todas las instancias `Date` anidadas en la llamada a `$queryRaw`. */
const collectDates = (value: unknown, out: Date[] = []): Date[] => {
  if (value instanceof Date) {
    out.push(value);
    return out;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectDates(item, out);
    return out;
  }
  if (value && typeof value === 'object') {
    for (const item of Object.values(value as Record<string, unknown>)) {
      collectDates(item, out);
    }
  }
  return out;
};

describe('performanceEvaluation dao – rango de fechas inclusivo (unit)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedPrisma.$queryRaw.mockResolvedValue([]);
    mockedPrisma.performanceEvaluation.count.mockResolvedValue(0);
  });

  it('endDate string YYYY-MM-DD incluye el día completo (23:59:59.999 UTC)', async () => {
    await performanceEvaluationDao.getAllPerformanceEvaluations(
      { startDate: '2026-01-01', endDate: '2026-01-31' },
      20,
      0
    );

    const countArg = mockedPrisma.performanceEvaluation.count.mock
      .calls[0]![0] as { where: { date: { gte: Date; lte: Date } } };

    expect(countArg.where.date).toEqual({
      gte: new Date('2026-01-01T00:00:00.000Z'),
      lte: new Date('2026-01-31T23:59:59.999Z'),
    });

    const rawDates = collectDates(
      mockedPrisma.$queryRaw.mock.calls[0] as unknown
    );
    expect(rawDates).toContainEqual(new Date('2026-01-01T00:00:00.000Z'));
    expect(rawDates).toContainEqual(new Date('2026-01-31T23:59:59.999Z'));
  });

  it('endDate Date (salida de Joi) también se lleva al final del día UTC', async () => {
    await performanceEvaluationDao.getAllPerformanceEvaluations(
      { endDate: new Date('2026-03-31T00:00:00.000Z') },
      10,
      0
    );

    const countArg = mockedPrisma.performanceEvaluation.count.mock
      .calls[0]![0] as { where: { date: { lte: Date } } };

    expect(countArg.where.date.lte).toEqual(
      new Date('2026-03-31T23:59:59.999Z')
    );

    const rawDates = collectDates(
      mockedPrisma.$queryRaw.mock.calls[0] as unknown
    );
    expect(rawDates).toContainEqual(new Date('2026-03-31T23:59:59.999Z'));
  });

  it('sin filtros de fecha no agrega condición de fecha ni bounds', async () => {
    await performanceEvaluationDao.getAllPerformanceEvaluations(
      { employeeId: 7 },
      10,
      0
    );

    const countArg = mockedPrisma.performanceEvaluation.count.mock
      .calls[0]![0] as { where: Record<string, unknown> };

    expect(countArg.where).toEqual({ employeeId: 7 });
    expect(
      collectDates(mockedPrisma.$queryRaw.mock.calls[0] as unknown)
    ).toHaveLength(0);
  });
});
