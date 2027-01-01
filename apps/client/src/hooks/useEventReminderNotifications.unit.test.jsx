import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useEventReminderNotifications } from './useEventReminderNotifications';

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
  SSE_EVENTS: { EVENT_REMINDER: 'event:reminder' },
}));
vi.mock('@/components/ui/use-toast', () => ({ useToast }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: tMock }) }));

describe('useEventReminderNotifications (Unit)', () => {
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

  it('shows a toast with window label when event:reminder arrives', () => {
    const { unmount } = renderHook(() => useEventReminderNotifications());

    act(() =>
      handlers.get('event:reminder')({
        eventTitle: 'Reunión',
        type: '24h',
      })
    );
    expect(toastMock).toHaveBeenCalledWith({
      title: 'event_reminder_toast_title',
      description: 'Reunión — event_reminder_24h',
    });

    act(() =>
      handlers.get('event:reminder')({ eventTitle: 'Reunión', type: '1h' })
    );
    expect(toastMock).toHaveBeenLastCalledWith({
      title: 'event_reminder_toast_title',
      description: 'Reunión — event_reminder_1h',
    });

    unmount();
    expect(handlers.size).toBe(0);
  });

  it('does not subscribe when the stream is disconnected', () => {
    useNotificationStream.mockReturnValue({
      isConnected: false,
      subscribe: subscribeMock,
    });
    renderHook(() => useEventReminderNotifications());
    expect(subscribeMock).not.toHaveBeenCalled();
  });
});
