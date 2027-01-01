import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import { useNotificationStream } from '@/hooks/useNotificationStream';
import { SSE_EVENTS } from '@/lib/sseClient';
import { useToast } from '@/components/ui/use-toast';

/**
 * Listens to SSE attendance lifecycle events:
 * - `event:waitlist-promoted`: user left the waitlist (registration confirmed)
 * - `event:cancelled`: an event the user registered for was cancelled
 */
export const useEventAttendanceNotifications = () => {
  const { subscribe, isConnected } = useNotificationStream();
  const { t } = useTranslation();
  const { toast } = useToast();

  useEffect(() => {
    if (!isConnected) return;

    const withTitle = (eventTitle, message) =>
      eventTitle ? `${eventTitle} — ${message}` : message;

    const offPromoted = subscribe(SSE_EVENTS.WAITLIST_PROMOTED, (data) => {
      if (!data) return;
      toast({
        title: t('event_waitlist_promoted_title'),
        description: withTitle(
          data.eventTitle,
          t('event_waitlist_promoted_message')
        ),
      });
    });

    const offCancelled = subscribe(SSE_EVENTS.EVENT_CANCELLED, (data) => {
      if (!data) return;
      toast({
        title: t('event_cancelled_title'),
        description: withTitle(data.eventTitle, t('event_cancelled_message')),
      });
    });

    return () => {
      offPromoted();
      offCancelled();
    };
  }, [isConnected, subscribe, t, toast]);
};
