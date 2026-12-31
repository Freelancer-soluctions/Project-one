import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import { useNotificationStream } from '@/hooks/useNotificationStream';
import { SSE_EVENTS } from '@/lib/sseClient';
import { useToast } from '@/components/ui/use-toast';

/**
 * Listens to the SSE `event:reminder` event and shows a toast with the event
 * title and the reminder window (24h / 1h).
 */
export const useEventReminderNotifications = () => {
  const { subscribe, isConnected } = useNotificationStream();
  const { t } = useTranslation();
  const { toast } = useToast();

  useEffect(() => {
    if (!isConnected) return;
    const offReminder = subscribe(SSE_EVENTS.EVENT_REMINDER, (data) => {
      if (!data) return;
      const windowLabel =
        data.type === '1h' ? t('event_reminder_1h') : t('event_reminder_24h');
      toast({
        title: t('event_reminder_toast_title'),
        description: `${data.eventTitle ?? ''} — ${windowLabel}`,
      });
    });
    return () => offReminder();
  }, [isConnected, subscribe, t, toast]);
};
