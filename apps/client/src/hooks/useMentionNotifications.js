// ============================================================
// useMentionNotifications.js — Hook para notificaciones SSE de menciones
// ============================================================
// Escucha el evento 'mention:new' del stream SSE y muestra un toast
// de shadcn/ui cuando alguien menciona al usuario actual en una nota.
// ============================================================

import { useEffect } from 'react';
import { useNotificationStream } from '@/hooks/useNotificationStream';
import { useMarkMentionsReadMutation } from '@/modules/notes/api/notesAPI';
import { SSE_EVENTS } from '@/lib/sseClient';
// El proyecto usa shadcn toast (use-toast.js), no sonner
import { useToast } from '@/components/ui/use-toast';

export const useMentionNotifications = () => {
  const { subscribe, isConnected } = useNotificationStream();
  const [markMentionsRead] = useMarkMentionsReadMutation();
  const { toast } = useToast();

  useEffect(() => {
    if (!isConnected) return;

    const offMention = subscribe(SSE_EVENTS.MENTION_NEW, (data) => {
      const { noteTitle, excerpt } = data?.payload || data || {};

      toast({
        title: `Nueva mención en "${noteTitle || 'Nota'}"`,
        description: excerpt || 'Te mencionaron en una nota',
        onClick: () => {
          markMentionsRead({})
            .unwrap()
            .catch(() => {});
          window.location.href = '/home/notes';
        },
      });
    });

    return () => offMention();
  }, [isConnected, subscribe, markMentionsRead, toast]);
};
