import { describe, it, expect, vi, beforeEach } from 'vitest';

const { daoMocks, emitMock } = vi.hoisted(() => ({
  emitMock: vi.fn(),
  daoMocks: {
    getNoteById: vi.fn(),
    getColumnById: vi.fn(),
    updateNoteById: vi.fn(),
    deleteRow: vi.fn(),
    updateNoteColumId: vi.fn(),
    syncNoteHashtags: vi.fn(),
    deleteMentionsByNoteId: vi.fn(),
    saveNoteMentions: vi.fn(),
  },
}));

vi.mock('./dao.js', () => daoMocks);

vi.mock('./utils/index.js', () => ({
  computeColorFromCode: vi.fn(() => 'ffffff'),
  extractMentionIds: vi.fn(async () => []),
}));

vi.mock('../../common/notificationBus.js', () => ({
  default: { emit: emitMock },
  BUS_EVENTS: {
    MENTION_CREATED: 'mention:created',
    MENTION_READ: 'mention:read',
  },
}));

import { updateNoteById, updateNoteColumId, deleteById } from './service.js';
import { ROLESCODES } from '../../utils/constants/enums.js';

const OWNER_ID = 5;
const OTHER_USER_ID = 9;

const makeNote = (overrides: Record<string, unknown> = {}) => ({
  id: 1,
  createdBy: OWNER_ID,
  columnId: 2,
  ...overrides,
});

describe('notes service – ownership/role checks (unit)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    daoMocks.getNoteById.mockResolvedValue(makeNote());
    daoMocks.getColumnById.mockResolvedValue({ id: 3, code: 'C02' });
    daoMocks.updateNoteById.mockResolvedValue({ id: 1 });
    daoMocks.updateNoteColumId.mockResolvedValue({ id: 1 });
    daoMocks.deleteRow.mockResolvedValue(undefined);
  });

  describe('updateNoteById (PATCH /notes/:id)', () => {
    it('allows the owner (USER) to update the note', async () => {
      await updateNoteById('1', { title: 'New' }, OWNER_ID, ROLESCODES.USER);

      expect(daoMocks.updateNoteById).toHaveBeenCalledOnce();
    });

    it('rejects a non-owner USER with 403 and does not update', async () => {
      await expect(
        updateNoteById('1', { title: 'Hijack' }, OTHER_USER_ID, ROLESCODES.USER)
      ).rejects.toMatchObject({ statusCode: 403 });

      expect(daoMocks.updateNoteById).not.toHaveBeenCalled();
    });

    it.each([ROLESCODES.ADMIN, ROLESCODES.MANAGER])(
      'allows a privileged role (%s) to update any note',
      async (role) => {
        await updateNoteById('1', { title: 'Moderated' }, OTHER_USER_ID, role);

        expect(daoMocks.updateNoteById).toHaveBeenCalledOnce();
      }
    );

    it('returns 404 when the note does not exist', async () => {
      daoMocks.getNoteById.mockResolvedValue(null);

      await expect(
        updateNoteById('999', { title: 'x' }, OWNER_ID, ROLESCODES.USER)
      ).rejects.toMatchObject({ statusCode: 404 });
    });

    it('allows the owner to change the column and recomputes the color', async () => {
      await updateNoteById('1', { columnId: 3 }, OWNER_ID, ROLESCODES.USER);

      expect(daoMocks.updateNoteById).toHaveBeenCalledWith(
        1,
        expect.objectContaining({ columnId: 3, color: 'ffffff' }),
        OWNER_ID
      );
    });
  });

  describe('updateNoteColumId (PATCH /notes/noteColumn)', () => {
    it('allows the owner to move the note', async () => {
      await updateNoteColumId(
        { id: 1, columnId: 3 },
        OWNER_ID,
        ROLESCODES.USER
      );

      expect(daoMocks.updateNoteColumId).toHaveBeenCalledWith(
        1,
        expect.objectContaining({ columnId: 3 })
      );
    });

    it('rejects a non-owner USER with 403 and does not move the note', async () => {
      await expect(
        updateNoteColumId(
          { id: 1, columnId: 3 },
          OTHER_USER_ID,
          ROLESCODES.USER
        )
      ).rejects.toMatchObject({ statusCode: 403 });

      expect(daoMocks.updateNoteColumId).not.toHaveBeenCalled();
    });

    it('allows a MANAGER to move any note', async () => {
      await updateNoteColumId(
        { id: 1, columnId: 3 },
        OTHER_USER_ID,
        ROLESCODES.MANAGER
      );

      expect(daoMocks.updateNoteColumId).toHaveBeenCalledOnce();
    });

    it('returns 404 when the note does not exist', async () => {
      daoMocks.getNoteById.mockResolvedValue(null);

      await expect(
        updateNoteColumId({ id: 404, columnId: 3 }, OWNER_ID, ROLESCODES.USER)
      ).rejects.toMatchObject({ statusCode: 404 });
    });
  });

  describe('deleteById (DELETE /notes/:id)', () => {
    it('allows the owner to delete the note', async () => {
      await deleteById('1', OWNER_ID, ROLESCODES.USER);

      expect(daoMocks.deleteRow).toHaveBeenCalledExactlyOnceWith(1);
    });

    it('rejects a non-owner USER with 403 and does not delete', async () => {
      await expect(
        deleteById('1', OTHER_USER_ID, ROLESCODES.USER)
      ).rejects.toMatchObject({ statusCode: 403 });

      expect(daoMocks.deleteRow).not.toHaveBeenCalled();
    });

    it('allows an ADMIN to delete any note', async () => {
      await deleteById('1', OTHER_USER_ID, ROLESCODES.ADMIN);

      expect(daoMocks.deleteRow).toHaveBeenCalledExactlyOnceWith(1);
    });

    it('returns 404 when the note does not exist', async () => {
      daoMocks.getNoteById.mockResolvedValue(null);

      await expect(
        deleteById('999', OWNER_ID, ROLESCODES.USER)
      ).rejects.toMatchObject({ statusCode: 404 });

      expect(daoMocks.deleteRow).not.toHaveBeenCalled();
    });
  });
});
