import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useIsAdminOrManager } from '@/hooks/useIsAdminOrManager';

import { DEFAULT_PAGE_SIZE } from '../constants';
import { buildDeleteAlertProps } from '../utils/alertProps';
import { makeSaveHandler, runDeleteFlow } from '../utils/eventsHandlers';

import { useEventsData } from './useEventsData';
import { useEventsQueryState } from './useEventsQueryState';

/**
 * Estado y handlers de la página de eventos: diálogos, alertas, consulta
 * y acciones de alta/edición/borrado.
 *
 * @returns {Object} Estado, datos y handlers listos para el render.
 */
export function useEventsPage() {
  const { t } = useTranslation();
  const canViewAttendees = useIsAdminOrManager();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [event, setEvent] = useState({});
  const [attendeesEvent, setAttendeesEvent] = useState(null);
  const [alertProps, setAlertProps] = useState({});
  const [openAlertDialog, setOpenAlertDialog] = useState(false);
  const pageSize = DEFAULT_PAGE_SIZE;
  const queryState = useEventsQueryState();
  const { pageIndex, searchQuery, filters } = queryState;

  const {
    createEvent,
    updateEvent,
    deleteEventById,
    dataTypes,
    dataEvents,
    isLoadingAny,
    refetchEvents,
  } = useEventsData(pageIndex, searchQuery, pageSize, filters);

  const handleEditEvent = (updatedEvent) => {
    setEvent(updatedEvent);
    setIsDialogOpen(true);
  };

  const handleSubmitDialog = makeSaveHandler({
    createMutation: createEvent,
    updateMutation: updateEvent,
    t,
    setAlertProps,
    setOpenAlertDialog,
    setIsDialogOpen,
  });

  const handleDeleteEvent = (id) => {
    const confirmDelete = () =>
      runDeleteFlow({
        deleteMutation: deleteEventById,
        id,
        t,
        setAlertProps,
        setOpenAlertDialog,
      });

    setAlertProps(buildDeleteAlertProps(t, confirmDelete));
    setOpenAlertDialog(true);
  };

  return {
    ...queryState,
    pageSize,
    dataTypes,
    dataEvents,
    isLoadingAny,
    refetchEvents,
    isDialogOpen,
    setIsDialogOpen,
    event,
    setEvent,
    attendeesEvent,
    setAttendeesEvent,
    alertProps,
    openAlertDialog,
    setOpenAlertDialog,
    canViewAttendees,
    handleEditEvent,
    handleSubmitDialog,
    handleDeleteEvent,
  };
}
