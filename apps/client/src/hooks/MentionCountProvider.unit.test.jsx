import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MentionCountProvider } from './MentionCountProvider';
import { useMentionCount } from './useMentionCount';

const { handlers, useNotificationStream, backlogResponse } = vi.hoisted(() => ({
  handlers: new Map(),
  useNotificationStream: vi.fn(),
  backlogResponse: { current: { data: [] } },
}));

vi.mock('@/hooks/useNotificationStream', () => ({ useNotificationStream }));
vi.mock('@/modules/notes/api/notesAPI', () => ({
  useGetMentionsBacklogQuery: () => ({ data: backlogResponse.current }),
}));
vi.mock('@/lib/sseClient', () => ({
  SSE_EVENTS: {
    MENTION_NEW: 'mention:new',
    MENTION_READ: 'mention:read',
  },
}));

const wrapper = ({ children }) => (
  <MentionCountProvider>{children}</MentionCountProvider>
);

describe('MentionCountProvider', () => {
  beforeEach(() => {
    handlers.clear();
    backlogResponse.current = { data: [] };
    useNotificationStream.mockReturnValue({
      isConnected: true,
      subscribe: (event, callback) => {
        handlers.set(event, callback);
        return () => handlers.delete(event);
      },
    });
  });

  it('loads backlog, tracks SSE mention events and unsubscribes on unmount', () => {
    backlogResponse.current = { data: [{ id: 1 }, { id: 2 }] };
    const { result, unmount } = renderHook(() => useMentionCount(), {
      wrapper,
    });

    expect(result.current).toEqual({ unreadCount: 2, isLoaded: true });

    act(() => handlers.get('mention:new')());
    expect(result.current.unreadCount).toBe(3);

    act(() => handlers.get('mention:read')({ mentionIds: [1, 2] }));
    expect(result.current.unreadCount).toBe(1);

    act(() => handlers.get('mention:read')({}));
    expect(result.current.unreadCount).toBe(0);

    unmount();
    expect(handlers.size).toBe(0);
  });
});
