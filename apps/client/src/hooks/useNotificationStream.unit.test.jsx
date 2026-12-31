import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useNotificationStream } from './useNotificationStream';

const { client, useSelector } = vi.hoisted(() => ({
  client: {
    getStatus: vi.fn(() => 'closed'),
    onStatus: vi.fn(),
    retain: vi.fn(),
    subscribe: vi.fn(),
    refresh: vi.fn(),
  },
  useSelector: vi.fn(),
}));

vi.mock('@/lib/sseClient', () => ({ default: client }));
vi.mock('react-redux', () => ({ useSelector }));

describe('useNotificationStream (Unit)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useSelector.mockReturnValue('token-1');
    client.getStatus.mockReturnValue('closed');
    client.onStatus.mockImplementation((listener) => {
      listener('open');
      return () => {};
    });
    client.retain.mockReturnValue(() => {});
    client.subscribe.mockReturnValue(() => {});
  });

  it('retains and releases the shared connection while a token exists', () => {
    const { result, unmount } = renderHook(() => useNotificationStream());

    expect(client.retain).toHaveBeenCalledWith({ channels: [] });
    expect(result.current.isConnected).toBe(true);
    expect(result.current.isError).toBe(false);

    const handler = () => {};
    act(() => {
      result.current.subscribe('mention:new', handler);
    });
    expect(client.subscribe).toHaveBeenCalledWith('mention:new', handler);

    unmount();
  });

  it('does not connect when there is no access token', () => {
    useSelector.mockReturnValue(undefined);
    const { result } = renderHook(() => useNotificationStream());
    expect(client.retain).not.toHaveBeenCalled();
    expect(result.current.status).toBe('closed');
  });
});
