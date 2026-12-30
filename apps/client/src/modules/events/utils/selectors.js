/**
 * @param {Object} dataEvents - Respuesta RTK Query de eventos.
 * @returns {Array} Lista de eventos (vacía si no hay datos).
 */
export const pickEventList = (dataEvents) => dataEvents?.data?.data || [];

/**
 * @param {Object} dataEvents - Respuesta RTK Query de eventos.
 * @returns {number} Total de eventos (0 si no hay datos).
 */
export const pickEventTotal = (dataEvents) => dataEvents?.data?.total || 0;
