import { useCallback, useEffect, useState } from 'react';
import { useSelector } from 'react-redux';

import sseClient from '@/lib/sseClient';

/**
 * React hook around the shared SSE notification stream.
 *
 * Retains the shared connection while mounted (refcounted, so several
 * components can consume the same stream without opening extra connections).
 * Returns the connection status and a `subscribe(event, handler)` helper.
 *
 * @param {Object} [options] - Hook options.
 * @param {string[]|string} [options.channels] - Optional SSE channels.
 * @returns {Object} `{ status, isConnected, isError, subscribe, refresh }`
 */
export const useNotificationStream = ({ channels } = {}) => {
  const token = useSelector((state) => state.auth.user?.data?.accessToken);
  const channelsKey = Array.isArray(channels)
    ? channels.join(',')
    : (channels ?? '');
  const [status, setStatus] = useState(() => sseClient.getStatus());

  useEffect(() => {
    if (!token) return;
    const offStatus = sseClient.onStatus(setStatus);
    const release = sseClient.retain({
      channels: channelsKey ? channelsKey.split(',') : [],
    });
    return () => {
      offStatus();
      release();
    };
  }, [token, channelsKey]);

  const subscribe = useCallback(
    (event, handler) => sseClient.subscribe(event, handler),
    []
  );

  const effectiveStatus = token ? status : 'closed';
  return {
    status: effectiveStatus,
    isConnected: effectiveStatus === 'open',
    isError: effectiveStatus === 'error',
    subscribe,
    refresh: sseClient.refresh,
  };
};
