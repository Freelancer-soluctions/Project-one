import { useState, useEffect } from 'react';
import PropTypes from 'prop-types';
import { useNotificationStream } from '@/hooks/useNotificationStream';
import { useGetMentionsBacklogQuery } from '@/modules/notes/api/notesAPI';
import { SSE_EVENTS } from '@/lib/sseClient';
import { MentionCountContext } from './useMentionCount';

export const MentionCountProvider = ({ children }) => {
  const { subscribe, isConnected } = useNotificationStream();
  const [eventState, setEventState] = useState({
    newCount: 0,
    readCount: 0,
    allRead: false,
  });

  const { data: backlogResponse } = useGetMentionsBacklogQuery(undefined, {
    skip: !isConnected,
  });

  useEffect(() => {
    if (!isConnected) return;

    const offNew = subscribe(SSE_EVENTS.MENTION_NEW, () =>
      setEventState((prev) => ({ ...prev, newCount: prev.newCount + 1 }))
    );

    const offRead = subscribe(SSE_EVENTS.MENTION_READ, (data) => {
      const readCount = data?.mentionIds?.length;
      setEventState((prev) =>
        readCount
          ? { ...prev, readCount: prev.readCount + readCount }
          : { newCount: 0, readCount: 0, allRead: true }
      );
    });

    return () => {
      offNew();
      offRead();
    };
  }, [isConnected, subscribe]);

  const backlogMentions = Array.isArray(backlogResponse?.data)
    ? backlogResponse.data
    : [];
  const isLoaded = Boolean(backlogResponse) || eventState.allRead;
  const baseCount = eventState.allRead ? 0 : backlogMentions.length;
  const unreadCount = Math.max(
    0,
    baseCount + eventState.newCount - eventState.readCount
  );

  return (
    <MentionCountContext.Provider value={{ unreadCount, isLoaded }}>
      {children}
    </MentionCountContext.Provider>
  );
};

MentionCountProvider.propTypes = {
  children: PropTypes.node.isRequired,
};
