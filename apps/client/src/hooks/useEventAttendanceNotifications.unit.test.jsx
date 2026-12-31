import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useEventAttendanceNotifications } from './useEventAttendanceNotifications';

const { subscribeMock, toastMock, useNotificationStream, useToast, tMock } =
  vi.hoisted(() => ({
    subscribeMock: vi.fn(),
    toastMock: vi.fn(),
    useNotificationStream: vi.fn(),
    useToast: vi.fn(),
    tMock: vi.fn((key) => key),
  }));

vi.mock('@/hooks/useNotificationStream', () => ({ useNotificationStream }));
vi.mock('@/lib/sseClient', () => ({
  SSE_EVENTS: {
    WAITLIST_PROMOTED: 'event:waitlist-promoted',
    EVENT_CANCELLED: 'event:cancelled',
  },
}));
vi.mock('@/components/ui/use-toast', () => ({ useToast }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: tMock }) }));

describe('useEventAttendanceNotifications (Unit)', () => {
  let handlers;

  beforeEach(() => {
    vi.clearAllMocks();
    handlers = new Map();
    subscribeMock.mockImplementation((event, cb) => {
      handlers.set(event, cb);
      return () => handlers.delete(event);
    });
    useNotificationStream.mockReturnValue({
      isConnected: true,
      subscribe: subscribeMock,
    });
    useToast.mockReturnValue({ toast: toastMock });
  });

  it('shows toasts for waitlist promotion and cancelled event', () => {
    const { unmount } = renderHook(() => useEventAttendanceNotifications());

    act(() =>
      handlers.get('event:waitlist-promoted')({
        eventTitle: 'Reunión',
      })
    );
    expect(toastMock).toHaveBeenCalledWith({
      title: 'event_waitlist_promoted_title',
      description: 'Reunión — event_waitlist_promoted_message',
    });

    act(() => handlers.get('event:cancelled')({ eventTitle: 'Conferencia' }));
    expect(toastMock).toHaveBeenLastCalledWith({
      title: 'event_cancelled_title',
      description: 'Conferencia — event_cancelled_message',
    });

    act(() => handlers.get('event:cancelled')({ eventTitle: '' }));
    expect(toastMock).toHaveBeenLastCalledWith({
      title: 'event_cancelled_title',
      description: 'event_cancelled_message',
    });

    unmount();
    expect(handlers.size).toBe(0);
  });

  it('does not subscribe while disconnected', () => {
    useNotificationStream.mockReturnValue({
      isConnected: false,
      subscribe: subscribeMock,
    });
    renderHook(() => useEventAttendanceNotifications());
    expect(subscribeMock).not.toHaveBeenCalled();
  });
});
