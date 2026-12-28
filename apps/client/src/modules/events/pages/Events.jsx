import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  EventDialog,
  EventList,
  EventFiltersForm,
  AttendeeListDialog,
  EMPTY_EVENT_FILTERS,
} from '../components';
import { useIsAdminOrManager } from '@/hooks/useIsAdminOrManager';
import AlertDialogComponent from '@/components/alertDialog/AlertDialog';
import { BackDashBoard } from '@/components/backDash/BackDashBoard';
import { Spinner } from '@/components/loader/Spinner';
import {
  useCreateEventMutation,
  useGetAllEventTypesQuery,
  useLazyGetAllEventsQuery,
  useUpdateEventByIdMutation,
  useDeleteEventByIdMutation,
} from '../api/eventsAPI';
import { DEFAULT_PAGE_SIZE } from '../constants';

/**
 * Construye las props del AlertDialog tras guardar (éxito o error).
 *
 * @param {Function} t - Traductor de i18next.
 * @param {boolean} isUpdate - true si la operación fue edición (no creación).
 * @param {boolean} isSuccess - true si la operación terminó bien.
 * @returns {Object} Props listas para el AlertDialogComponent.
 */
const buildSaveAlertProps = (t, isUpdate, isSuccess) => ({
  alertTitle: t(
    isSuccess ? (isUpdate ? 'update_record' : 'add_record') : 'error'
  ),
  alertMessage: t(
    isSuccess
      ? isUpdate
        ? 'updated_successfully'
        : 'added_successfully'
      : 'something_went_wrong'
  ),
  cancel: false,
  success: isSuccess,
  onSuccess: () => {},
  variantSuccess: isSuccess ? 'info' : 'destructive',
});

/**
 * @param {Array<boolean>} flags - Estados de carga/fetch a evaluar.
 * @returns {boolean} true si al menos uno está activo.
 */
const isAnyLoading = (...flags) => flags.some(Boolean);

/**
 * Traduce el estado de filtros de la UI a los argumentos de `getAllEvents`.
 * Descarta sentinels `all`/valores vacíos y convierte `type` a número.
 *
 * @param {Object} p - Contexto de la consulta.
 * @param {number} p.page - Página (1-index).
 * @param {number} p.limit - Tamaño de página.
 * @param {string} p.search - Búsqueda libre.
 * @param {Object} p.filters - Filtros de la UI.
 * @returns {Object} Argumentos listos para el lazy query.
 */
export const buildEventsRequestArgs = ({
  page,
  limit,
  search,
  filters = {},
}) => {
  const args = { page, limit, search };
  if (filters.type && filters.type !== 'all') {
    const parsedType = Number(filters.type);
    if (!Number.isNaN(parsedType)) args.type = parsedType;
  }
  if (filters.dateFrom) args.dateFrom = filters.dateFrom;
  if (filters.dateTo) args.dateTo = filters.dateTo;
  if (filters.speaker) args.speaker = filters.speaker;
  if (filters.status && filters.status !== 'all') args.status = filters.status;
  if (filters.modality && filters.modality !== 'all') {
    args.modality = filters.modality;
  }
  return args;
};

/**
 * @param {Object} dataEvents - Respuesta RTK Query de eventos.
 * @returns {Array} Lista de eventos (vacía si no hay datos).
 */
const pickEventList = (dataEvents) => dataEvents?.data?.data || [];

/**
 * @param {Object} dataEvents - Respuesta RTK Query de eventos.
 * @returns {number} Total de eventos (0 si no hay datos).
 */
const pickEventTotal = (dataEvents) => dataEvents?.data?.total || 0;

/**
 * Construye las props del AlertDialog de confirmación de borrado.
 *
 * @param {Function} t - Traductor.
 * @param {Function} confirmDelete - Acción de borrado ya preparada.
 * @returns {Object} Props para el AlertDialogComponent.
 */
const buildDeleteAlertProps = (t, confirmDelete) => ({
  alertTitle: t('delete_record'),
  alertMessage: t('request_delete_record'),
  cancel: true,
  success: false,
  destructive: true,
  variantSuccess: '',
  variantDestructive: 'destructive',
  onSuccess: () => {},
  onDelete: confirmDelete,
});

/**
 * Muestra el AlertDialog de resultado tras borrar un evento.
 *
 * @param {Object} p - Dependencias del flujo.
 * @param {Object} p.deleteMutation - Mutación RTK de borrado.
 * @param {number} p.id - Id del evento.
 * @param {Function} p.t - Traductor.
 * @param {Function} p.setAlertProps - Setter de props del alert.
 * @param {Function} p.setOpenAlertDialog - Setter de apertura del alert.
 */
const runDeleteFlow = async ({
  deleteMutation,
  id,
  t,
  setAlertProps,
  setOpenAlertDialog,
}) => {
  try {
    await deleteMutation(id).unwrap();
    setAlertProps({
      alertTitle: '',
      alertMessage: t('deleted_successfully'),
      cancel: false,
      success: true,
      onSuccess: () => {},
      variantSuccess: 'info',
    });
    setOpenAlertDialog(true);
  } catch (err) {
    console.error('Error deleting:', err);
  }
};

/**
 * Envía el form de eventos (crea o actualiza según venga id) y muestra el
 * resultado en el AlertDialog. Devuelve el handler listo para el dialog.
 *
 * @param {Object} p - Dependencias del flujo.
 * @param {Object} p.createMutation - Mutación RTK de creación.
 * @param {Object} p.updateMutation - Mutación RTK de actualización.
 * @param {Function} p.t - Traductor.
 * @param {Function} p.setAlertProps - Setter de props del alert.
 * @param {Function} p.setOpenAlertDialog - Setter de apertura del alert.
 * @param {Function} p.setIsDialogOpen - Setter de apertura del dialog.
 * @returns {Function} onSubmit(result).
 */
const makeSaveHandler = ({
  createMutation,
  updateMutation,
  t,
  setAlertProps,
  setOpenAlertDialog,
  setIsDialogOpen,
}) =>
  async function onSubmit(result) {
    try {
      if (result?.id) {
        await updateMutation({ id: result.id, data: result.body }).unwrap();
      } else {
        await createMutation(result).unwrap();
      }

      setAlertProps(buildSaveAlertProps(t, result?.id, true));
      setOpenAlertDialog(true);
      setIsDialogOpen(false);
    } catch {
      // Error capturado pero no usado; el alert de error se muestra abajo.
      setAlertProps(buildSaveAlertProps(t, result?.id, false));
      setOpenAlertDialog(true);
    }
  };

/**
 * Layout de la página de eventos: agrupa estado plano + handlers + setters
 * y renderiza. Función pura de render (sin hooks), por eso no es componente.
 *
 * @param {Object} p - Estado, handlers y setters de la página.
 * @returns {JSX.Element} Página completa.
 */
const buildEventsLayout = ({
  t,
  searchQuery,
  isLoadingAny,
  dataTypes,
  dataEvents,
  pageIndex,
  pageSize,
  isDialogOpen,
  openAlertDialog,
  alertProps,
  event,
  filters,
  attendeesEvent,
  handlers: {
    onSearchChange,
    onFilterChange,
    onClearFilters,
    onPageChange,
    onEdit,
    onDelete,
    onAttendStatusChange,
    onViewAttendees,
    onAttendeesOpenChange,
    onSubmitDialog,
  },
  setters: { setIsDialogOpen, setOpenAlertDialog, setEvent },
}) => (
  <>
    <BackDashBoard link={'/home'} moduleName={t('events')} />
    <div className="relative flex flex-col h-screen">
      {/* Show spinner when loading or fetching */}
      {isLoadingAny && <Spinner />}
      {/* Header fijo */}
      <EventFiltersForm
        setSearchQuery={onSearchChange}
        searchQuery={searchQuery}
        setIsDialogOpen={setIsDialogOpen}
        setEvent={setEvent}
        filters={filters}
        onFilterChange={onFilterChange}
        onClearFilters={onClearFilters}
        eventTypes={dataTypes?.data || []}
      />
      {/* Contenedor con scroll */}
      <div className="flex-1 p-4 overflow-y-auto sm:p-6">
        <EventList
          events={pickEventList(dataEvents)}
          pageIndex={pageIndex}
          pageSize={pageSize}
          total={pickEventTotal(dataEvents)}
          onPageChange={onPageChange}
          onEdit={onEdit}
          onDelete={onDelete}
          onAttendStatusChange={onAttendStatusChange}
          onViewAttendees={onViewAttendees}
        />
      </div>

      <EventDialog
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        onSubmit={onSubmitDialog}
        event={event}
        dataTypes={dataTypes?.data}
      />

      <AttendeeListDialog
        open={Boolean(attendeesEvent)}
        onOpenChange={onAttendeesOpenChange}
        event={attendeesEvent}
      />

      <AlertDialogComponent
        openAlertDialog={openAlertDialog}
        setOpenAlertDialog={setOpenAlertDialog}
        alertProps={alertProps}
      />
    </div>
  </>
);

/**
 * Hook local: datos de eventos + tipos y banderas de carga/fetch.
 * Agrupa el cableado RTK Query (queries perezosas, abort en desmonte).
 *
 * @param {number} pageIndex - Página actual (0-index).
 * @param {string} searchQuery - Búsqueda activa.
 * @param {number} pageSize - Tamaño de página.
 * @param {Object} filters - Filtros avanzados activos.
 * @returns {Object} Datos y banderas de carga de eventos/tipos.
 */
function useEventsData(pageIndex, searchQuery, pageSize, filters) {
  const [createEvent, { isLoading: isLoadingPost }] = useCreateEventMutation();

  const [updateEvent, { isLoading: isLoadingPut }] =
    useUpdateEventByIdMutation();
  const [deleteEventById, { isLoading: isLoadingDelete }] =
    useDeleteEventByIdMutation();

  const {
    data: dataTypes = { data: [] },
    isLoading: isLoadingTypes,
    isFetching: isFetchingTypes,
  } = useGetAllEventTypesQuery();

  const [
    triggerGetAllEvents,
    {
      data: dataEvents = { data: { data: [], total: 0 } },
      isLoading: isLoadingEvents,
      isFetching: isFetchingEvents,
    },
  ] = useLazyGetAllEventsQuery();

  const buildArgs = useCallback(
    () =>
      buildEventsRequestArgs({
        page: pageIndex + 1,
        limit: pageSize,
        search: searchQuery,
        filters,
      }),
    [pageIndex, pageSize, searchQuery, filters]
  );

  useEffect(() => {
    const promise = triggerGetAllEvents(buildArgs());
    return () => {
      promise.abort();
    };
  }, [buildArgs, triggerGetAllEvents]);

  const refetchEvents = useCallback(() => {
    triggerGetAllEvents(buildArgs());
  }, [buildArgs, triggerGetAllEvents]);

  const isLoadingAny = isAnyLoading(
    isLoadingEvents,
    isLoadingPost,
    isLoadingPut,
    isLoadingTypes,
    isLoadingDelete,
    isFetchingTypes,
    isFetchingEvents
  );

  return {
    createEvent,
    updateEvent,
    deleteEventById,
    dataTypes,
    dataEvents,
    isLoadingAny,
    refetchEvents,
  };
}

/**
 * Estado de búsqueda, filtros avanzados y paginación con sus handlers.
 *
 * @returns {Object} Estado actual y callbacks de la consulta.
 */
function useEventsQueryState() {
  const [searchQuery, setSearchQuery] = useState('');
  const [filters, setFilters] = useState(EMPTY_EVENT_FILTERS);
  const [pageIndex, setPageIndex] = useState(0);

  const handleSearchChange = useCallback((value) => {
    setSearchQuery(value);
    setPageIndex(0);
  }, []);

  const handleFilterChange = useCallback((field, value) => {
    setFilters((prev) => ({ ...prev, [field]: value }));
    setPageIndex(0);
  }, []);

  const handleClearFilters = useCallback(() => {
    setFilters(EMPTY_EVENT_FILTERS);
    setPageIndex(0);
  }, []);

  const handlePageChange = useCallback((newPageIndex) => {
    setPageIndex(newPageIndex);
  }, []);

  return {
    searchQuery,
    filters,
    pageIndex,
    handleSearchChange,
    handleFilterChange,
    handleClearFilters,
    handlePageChange,
  };
}

// eslint-disable-next-line max-lines-per-function -- pre-existing large page component; refactor deferred
export default function Events() {
  const { t } = useTranslation();
  const canViewAttendees = useIsAdminOrManager();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [event, setEvent] = useState({});
  const [attendeesEvent, setAttendeesEvent] = useState(null);
  const [alertProps, setAlertProps] = useState({});
  const [openAlertDialog, setOpenAlertDialog] = useState(false);
  const pageSize = DEFAULT_PAGE_SIZE;
  const {
    searchQuery,
    filters,
    pageIndex,
    handleSearchChange,
    handleFilterChange,
    handleClearFilters,
    handlePageChange,
  } = useEventsQueryState();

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

  const handleAddEvent = makeSaveHandler({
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

  return buildEventsLayout({
    t,
    searchQuery,
    isLoadingAny,
    dataTypes,
    dataEvents,
    pageIndex,
    pageSize,
    isDialogOpen,
    openAlertDialog,
    alertProps,
    event,
    filters,
    attendeesEvent,
    handlers: {
      onSearchChange: handleSearchChange,
      onFilterChange: handleFilterChange,
      onClearFilters: handleClearFilters,
      onPageChange: handlePageChange,
      onEdit: handleEditEvent,
      onDelete: handleDeleteEvent,
      onAttendStatusChange: refetchEvents,
      onViewAttendees: canViewAttendees
        ? (selectedEvent) => setAttendeesEvent(selectedEvent)
        : undefined,
      onAttendeesOpenChange: (open) => {
        if (!open) setAttendeesEvent(null);
      },
      onSubmitDialog: handleAddEvent,
    },
    setters: { setIsDialogOpen, setOpenAlertDialog, setEvent },
  });
}
