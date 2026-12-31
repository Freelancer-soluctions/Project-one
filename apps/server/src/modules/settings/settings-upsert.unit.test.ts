import { describe, it, expect, beforeEach, vi } from 'vitest';
import { prisma } from '../../config/db.js';
import * as settingsDao from './dao.js';

/**
 * Regresión de la carrera check-then-create del upsert de settings.
 *
 * El service leía la fila del usuario y creaba si no existía; dos peticiones
 * concurrentes en el primer login chocaban contra la nueva unique `userId`
 * (P2002 → 500). El dao usa ahora un único `upsert` atómico por `userId`.
 * La BD se mockea: este test fija la forma exacta del upsert (where/create/
 * update) y que `createdOn` solo viaja en create y `updatedOn` solo en update.
 */

vi.mock('../../config/db.js', () => ({
  prisma: {
    settings: {
      upsert: vi.fn(),
    },
  },
  Prisma: {},
}));

const mockedPrisma = vi.mocked(prisma, true);

describe('settings dao – upsert atómico por userId (unit)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedPrisma.settings.upsert.mockResolvedValue({
      id: 1,
      userId: 7,
    } as never);
  });

  it('language: un solo upsert con where { userId }, createdOn solo en create y updatedOn solo en update', async () => {
    const createdOn = new Date('2026-12-28T10:00:00.000Z');
    const updatedOn = new Date('2026-12-28T10:00:00.000Z');

    await settingsDao.createOrUpdateSettingsLanguage(
      { language: 'en', createdOn, updatedOn },
      7
    );

    expect(mockedPrisma.settings.upsert).toHaveBeenCalledExactlyOnceWith({
      where: { userId: 7 },
      create: {
        language: 'en',
        createdOn,
        userSettingCreated: { connect: { id: 7 } },
      },
      update: {
        language: 'en',
        updatedOn,
      },
    });
  });

  it('display: despliega las opciones planas en create y update, sin anidar displayOptions', async () => {
    const createdOn = new Date('2026-12-28T10:00:00.000Z');
    const updatedOn = new Date('2026-12-28T10:00:00.000Z');

    await settingsDao.createOrUpdateSettingsDisplay(
      {
        displayEvents: true,
        displayNotes: false,
        createdOn,
        updatedOn,
      },
      3
    );

    expect(mockedPrisma.settings.upsert).toHaveBeenCalledExactlyOnceWith({
      where: { userId: 3 },
      create: {
        displayEvents: true,
        displayNotes: false,
        createdOn,
        userSettingCreated: { connect: { id: 3 } },
      },
      update: {
        displayEvents: true,
        displayNotes: false,
        updatedOn,
      },
    });
  });

  it('no incluye createdOn en update ni updatedOn en create cuando faltan', async () => {
    await settingsDao.createOrUpdateSettingsLanguage({ language: 'es' }, 5);

    const call = mockedPrisma.settings.upsert.mock.calls[0]![0] as {
      create: Record<string, unknown>;
      update: Record<string, unknown>;
    };

    expect(call.create).not.toHaveProperty('updatedOn');
    expect(call.update).not.toHaveProperty('createdOn');
  });
});
