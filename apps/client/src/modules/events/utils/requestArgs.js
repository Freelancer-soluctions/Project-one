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
