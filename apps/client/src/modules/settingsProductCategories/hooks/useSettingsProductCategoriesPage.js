import { useState, useEffect } from 'react';

import { useLazyGetAllCategoriesQuery } from '../api/SettingsProductCategoriesAPI';

/**
 * Page state: lazy query trigger, filters/pagination and form
 * visibility. El efecto de `getAllCategories` es la única fuente de
 * verdad para disparar la consulta al backend.
 */
export function useSettingsProductCategoriesPage() {
  const [showForm, setShowForm] = useState(false);
  const [selectedRow, setSelectedRow] = useState(null);
  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: 20,
  });
  const [filters, setFilters] = useState({});

  const [
    getAllCategories,
    {
      data: dataCategories = { data: [] },
      isLoading: isLoadingCategories,
      isFetching: isFetchingCategories,
    },
  ] = useLazyGetAllCategoriesQuery();

  useEffect(() => {
    getAllCategories({
      page: pagination.pageIndex + 1,
      limit: pagination.pageSize,
      ...filters,
    });
  }, [pagination.pageIndex, pagination.pageSize, filters, getAllCategories]);

  return {
    showForm,
    setShowForm,
    selectedRow,
    setSelectedRow,
    pagination,
    setPagination,
    setFilters,
    dataCategories,
    isLoadingCategories,
    isFetchingCategories,
  };
}
