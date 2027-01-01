import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router';

import { useLazyGetAllProductsQuery } from '@/api/productsAPI';
import { useLoadingState } from '@/hooks/useLoadingState';

import { useProductsFilterData } from './useProductsFilterData';

/**
 * Page state: pagination/filters, lazy query trigger and filter catalog
 * data. El efecto de `trigger` es la única fuente de verdad para
 * disparar la consulta al backend.
 */
export function useProductsPage() {
  const navigate = useNavigate();
  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: 20,
  });
  const [filters, setFilters] = useState({});

  const {
    datastatus,
    dataCategory,
    dataProviders,
    isLoadingFilters,
    isFetchingFilters,
  } = useProductsFilterData();

  const [
    trigger,
    { data: dataProducts = { data: [] }, isLoading, isFetching },
  ] = useLazyGetAllProductsQuery();

  const { isLoading: isLoadingAny, isFetching: isFetchingAny } =
    useLoadingState([
      { isLoading, isFetching },
      { isLoading: isLoadingFilters, isFetching: isFetchingFilters },
    ]);

  useEffect(() => {
    trigger({
      page: pagination.pageIndex + 1,
      limit: pagination.pageSize,
      ...filters,
    });
  }, [pagination.pageIndex, pagination.pageSize, filters, trigger]);

  return {
    navigate,
    pagination,
    setPagination,
    setFilters,
    datastatus,
    dataCategory,
    dataProviders,
    dataProducts,
    isLoadingAny,
    isFetchingAny,
  };
}
