import { useState, useCallback } from 'react';

import { EMPTY_EVENT_FILTERS } from '../components/EventFiltersForm';

/**
 * Estado de búsqueda, filtros avanzados y paginación con sus handlers.
 *
 * @returns {Object} Estado actual y callbacks de la consulta.
 */
export function useEventsQueryState() {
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
