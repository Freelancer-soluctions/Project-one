import { useState, useMemo, useEffect } from 'react';
import { useDispatch } from 'react-redux';
import { useLocation } from 'react-router';

import {
  useGetAllNotesQuery,
  useCreateNoteMutation,
  useUpdateNoteColumIdMutation,
  useUpdateNoteByIdMutation,
  useDeleteNoteByIdMutation,
  useCreateHashtagMutation,
  useUpdateHashtagMutation,
  useDeleteHashtagMutation,
} from '@/api/notesAPI';
import notesApi from '@/api/notesAPI';
import { useNotificationStream } from '@/hooks/useNotificationStream';
import { useMentionNotifications } from '@/hooks/useMentionNotifications';
import { SSE_EVENTS } from '@/lib/sseClient';

/**
 * Page state: filters, dialog/alert visibility and all notes/hashtag
 * queries. Lee el filtro y el scope iniciales de `location.state`.
 */
export function useNotesPage() {
  const location = useLocation();
  const [openAlertDialog, setOpenAlertDialog] = useState(false);
  const [open, setOpen] = useState(false);
  const [alertProps, setAlertProps] = useState({});
  const [selectedHashtagIds, setSelectedHashtagIds] = useState([]);
  const dispatch = useDispatch();
  const { subscribe } = useNotificationStream();

  // Activar notificaciones de menciones en tiempo real via SSE
  useMentionNotifications();

  const initialFilters = useMemo(() => {
    return {
      searchTerm: '',
      statusCode: location.state?.filter ?? '',
      isFavorite: false,
      scope: location.state?.scope ?? 'mine',
    };
  }, [location.state?.filter, location.state?.scope]);
  const [filters, setFilters] = useState(initialFilters);

  // Invalidar cache de Notes cuando se recibe mention:read (SSE)
  useEffect(() => {
    const offMentionRead = subscribe(SSE_EVENTS.MENTION_READ, () => {
      dispatch(notesApi.util.invalidateTags(['Notes']));
    });
    return offMentionRead;
  }, [subscribe, dispatch]);

  const {
    data: dataNotes = { data: [] },
    isLoading: isLoadingNotes,
    isFetching: isFetchingNotes,
  } = useGetAllNotesQuery(filters);

  const [createNote, { isLoading: isLoadingPost }] = useCreateNoteMutation();
  const [updateNoteColumId, { isLoading: isLoadingPut }] =
    useUpdateNoteColumIdMutation();
  const [updateNoteById, { isLoading: isLoadingPutCard }] =
    useUpdateNoteByIdMutation();
  const [deleteNoteById, { isLoading: isLoadingDelete }] =
    useDeleteNoteByIdMutation();
  const [createHashtag, { isLoading: isLoadingPostHashT }] =
    useCreateHashtagMutation();
  const [updateHashtag, { isLoading: isLoadingPutHashT }] =
    useUpdateHashtagMutation();
  const [deleteHashtag, { isLoading: isLoadingDeleteHashT }] =
    useDeleteHashtagMutation();

  const isLoadingPage =
    isLoadingNotes ||
    isLoadingPut ||
    isLoadingPost ||
    isLoadingDelete ||
    isLoadingPostHashT ||
    isLoadingDeleteHashT ||
    isLoadingPutHashT ||
    isLoadingPutCard ||
    isFetchingNotes;

  return {
    openAlertDialog,
    setOpenAlertDialog,
    open,
    setOpen,
    alertProps,
    setAlertProps,
    selectedHashtagIds,
    setSelectedHashtagIds,
    filters,
    setFilters,
    dataNotes,
    isLoadingPage,
    createNote,
    updateNoteColumId,
    updateNoteById,
    deleteNoteById,
    createHashtag,
    updateHashtag,
    deleteHashtag,
  };
}
