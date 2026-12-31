/* React-specific entry point that automatically generates
   hooks corresponding to the defined endpoints */
import { createApi } from '@reduxjs/toolkit/query/react';

import { axiosPrivateBaseQuery } from '@/config/axios';

/**
 * Normaliza un filtro opcional: descarta null/undefined/'' y el sentinel 'all'.
 *
 * @param {*} value - Valor del filtro.
 * @returns {boolean} true si el filtro debe enviarse.
 */
const hasFilterValue = (value) =>
  value !== undefined && value !== null && value !== '' && value !== 'all';

/**
 * Construye los query params de `GET /events` a partir del estado del filtro.
 *
 * @param {Object} [args] - Filtros y paginación.
 * @param {number} args.page - Página (1-index).
 * @param {number} args.limit - Tamaño de página.
 * @param {string} [args.search] - Búsqueda libre (viaja como `searchQuery`).
 * @param {number|string} [args.type] - Id numérico del tipo de evento.
 * @param {string} [args.dateFrom] - Fecha ISO inicial.
 * @param {string} [args.dateTo] - Fecha ISO final.
 * @param {string} [args.speaker] - Orador.
 * @param {string} [args.status] - `upcoming` | `past` | `all`.
 * @param {string} [args.modality] - `ONLINE` | `IN_PERSON` | `HYBRID`.
 * @returns {Object} Params listos para RTK Query.
 */
export const buildEventsQueryParams = ({
  page,
  limit,
  search,
  type,
  dateFrom,
  dateTo,
  speaker,
  status,
  modality,
} = {}) => {
  const params = { page, limit };
  if (hasFilterValue(search)) params.searchQuery = search;
  if (hasFilterValue(type)) {
    const parsedType = Number(type);
    if (!Number.isNaN(parsedType)) params.type = parsedType;
  }
  if (hasFilterValue(dateFrom)) params.dateFrom = dateFrom;
  if (hasFilterValue(dateTo)) params.dateTo = dateTo;
  if (hasFilterValue(speaker)) params.speaker = speaker;
  if (hasFilterValue(status)) params.status = status;
  if (hasFilterValue(modality)) params.modality = modality;
  return params;
};

// Define a service using a base URL and expected endpoints
const eventsApi = createApi({
  reducerPath: 'eventsApi',
  baseQuery: axiosPrivateBaseQuery({
    baseUrl: import.meta.env.VITE_API_URL || 'http://localhost:3000/api/v1',
  }),
  tagTypes: ['Events'], // Agrega un tag identificador
  endpoints: (builder) => ({
    getAllEvents: builder.query({
      query: (args = {}) => ({
        url: `/events`,
        method: 'GET',
        params: buildEventsQueryParams(args),
      }),
      providesTags: ['Events'], // Indica que este endpoint usa el tag 'Notes'
    }),
    getAllEventTypes: builder.query({
      query: () => ({
        url: `/events/eventTypes`,
        method: 'GET',
      }),
    }),

    updateEventById: builder.mutation({
      query: ({ id, data }) => ({
        url: `/events/${id}`,
        method: 'PATCH',
        body: { ...data },
      }),
      invalidatesTags: ['Events'], // Invalida el cache de 'Events' para volver a consultar
    }),
    createEvent: builder.mutation({
      query: (body) => ({
        url: `/events/`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Events'], // Invalida el cache de 'Events' para volver a consultar
    }),
    deleteEventById: builder.mutation({
      query(id) {
        return {
          url: `/events/${id}`,
          method: 'DELETE',
        };
      },
      invalidatesTags: ['Events'], // Invalida el cache de 'Notes' para volver a consultar
    }),
    // === RSVP Endpoints ===
    registerForEvent: builder.mutation({
      query: (eventId) => ({
        url: `/events/${eventId}/register`,
        method: 'POST',
      }),
      invalidatesTags: ['Events'],
    }),
    cancelRegistration: builder.mutation({
      query: (eventId) => ({
        url: `/events/${eventId}/register`,
        method: 'DELETE',
      }),
      invalidatesTags: ['Events'],
    }),
    listAttendees: builder.query({
      query: ({ eventId, ...params }) => ({
        url: `/events/${eventId}/attendees`,
        method: 'GET',
        params,
      }),
      providesTags: ['Events'],
    }),
    updateAttendeeStatus: builder.mutation({
      query: ({ eventId, attendeeId, data }) => ({
        url: `/events/${eventId}/attendees/${attendeeId}`,
        method: 'PATCH',
        body: data,
      }),
      invalidatesTags: ['Events'],
    }),
  }),
});

// Export hooks for usage in functional components, which are
// auto-generated based on the defined endpoints
export const {
  useGetAllEventsQuery,
  useLazyGetAllEventsQuery,
  useCreateEventMutation,
  useGetAllEventTypesQuery,
  useUpdateEventByIdMutation,
  useDeleteEventByIdMutation,
  useRegisterForEventMutation,
  useCancelRegistrationMutation,
  useLazyListAttendeesQuery,
  useUpdateAttendeeStatusMutation,
} = eventsApi;

export default eventsApi;
