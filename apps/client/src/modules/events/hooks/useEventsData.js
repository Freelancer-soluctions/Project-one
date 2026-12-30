import { useCallback, useEffect } from 'react';

import {
  useCreateEventMutation,
  useGetAllEventTypesQuery,
  useLazyGetAllEventsQuery,
  useUpdateEventByIdMutation,
  useDeleteEventByIdMutation,
} from '@/api/eventsAPI';

import { buildEventsRequestArgs } from '../utils/requestArgs';

/** @param {...boolean} flags - Estados de carga/fetch a evaluar. @returns {boolean} true si al menos uno está activo. */
const isAnyLoading = (...flags) => flags.some(Boolean);

/**
 * Hook: datos de eventos + tipos y banderas de carga/fetch.
 * Agrupa el cableado RTK Query (queries perezosas, abort en desmonte).
 *
 * @param {number} pageIndex - Página actual (0-index).
 * @param {string} searchQuery - Búsqueda activa.
 * @param {number} pageSize - Tamaño de página.
 * @param {Object} filters - Filtros avanzados activos.
 * @returns {Object} Datos y banderas de carga de eventos/tipos.
 */
export function useEventsData(pageIndex, searchQuery, pageSize, filters) {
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
