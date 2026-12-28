import { describe, it, expect, vi, beforeEach } from 'vitest';

const { emitMock, getUnreadMentionsForUser, markMentionsAsRead } = vi.hoisted(
  () => ({
    emitMock: vi.fn(),
    getUnreadMentionsForUser: vi.fn(),
    markMentionsAsRead: vi.fn(),
  })
);

vi.mock('./dao.js', () => ({
  getUnreadMentionsForUser,
  markMentionsAsRead,
}));

vi.mock('../../common/notificationBus.js', () => ({
  default: { emit: emitMock },
  BUS_EVENTS: {
    MENTION_CREATED: 'mention:created',
    MENTION_READ: 'mention:read',
  },
}));

import { getMentionsBacklog, markMentionsRead } from './service.js';

describe('Notes mentions – SSE service helpers (Unit)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('maps unread mentions into the backlog shape', async () => {
    getUnreadMentionsForUser.mockResolvedValue([
      {
        id: 5,
        createdOn: new Date('2026-01-15T12:00:00.000Z'),
        mentionedByUser: { id: 2, name: 'Ana', picture: null },
        note: { id: 9, title: 'Una nota bastante larga '.repeat(8) },
      },
    ]);

    const backlog = await getMentionsBacklog(7);

    expect(getUnreadMentionsForUser).toHaveBeenCalledWith(7);
    expect(backlog).toHaveLength(1);
    expect(backlog[0]).toMatchObject({
      id: 5,
      actor: { id: 2, name: 'Ana', picture: null },
      note: { id: 9 },
      createdAt: '2026-01-15T12:00:00.000Z',
    });
    expect(backlog[0]!.excerpt.endsWith('...')).toBe(true);
  });

  it('marks specific mentions as read and emits MENTION_READ', async () => {
    markMentionsAsRead.mockResolvedValue({ count: 2 });

    await markMentionsRead(7, [1, 2]);

    expect(markMentionsAsRead).toHaveBeenCalledWith(7, [1, 2]);
    expect(emitMock).toHaveBeenCalledWith('mention:read', {
      userId: 7,
      mentionIds: [1, 2],
    });
  });

  it('marks all unread mentions as read when mentionIds omitted', async () => {
    markMentionsAsRead.mockResolvedValue({ count: 3 });

    await markMentionsRead(7);

    expect(markMentionsAsRead).toHaveBeenCalledWith(7, undefined);
    expect(emitMock).toHaveBeenCalledWith('mention:read', {
      userId: 7,
      mentionIds: undefined,
    });
  });

  it('does nothing for an empty mentionIds array', async () => {
    const result = await markMentionsRead(7, []);

    expect(result.message).toBe('No mentions updated');
    expect(markMentionsAsRead).not.toHaveBeenCalled();
    expect(emitMock).not.toHaveBeenCalled();
  });
});
