import { useState, useEffect } from 'react';

import {
  useLazyGetAllProvidersQuery,
  useUpdateProviderByIdMutation,
  useCreateProviderMutation,
  useDeleteProviderByIdMutation,
} from '@/api/providersAPI';

/**
 * Page state: lazy query trigger, mutations and dialog/alert/pagination
 * state. El efecto de `getAllProviders` es la única fuente de verdad
 * para disparar la consulta al backend: se ejecuta al montar y cuando
 * cambian página, tamaño de página o filtros.
 */
export function useProvidersPage() {
  const [selectedRow, setSelectedRow] = useState(null);
  const [openDialog, setOpenDialog] = useState(false);
  const [openAlertDialog, setOpenAlertDialog] = useState(false);
  const [alertProps, setAlertProps] = useState({});
  const [actionDialog, setActionDialog] = useState('');
  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: 20,
  });
  const [filters, setFilters] = useState({});

  const [
    getAllProviders,
    {
      data: dataProviders = { data: [] },
      isLoading: isLoadingProviders,
      isFetching: isFetchingProviders,
    },
  ] = useLazyGetAllProvidersQuery();
  const [updateProviderById, { isLoading: isLoadingPut }] =
    useUpdateProviderByIdMutation();

  const [createProvider, { isLoading: isLoadingPost }] =
    useCreateProviderMutation();
  const [deleteProviderById, { isLoading: isLoadingDelete }] =
    useDeleteProviderByIdMutation();

  useEffect(() => {
    getAllProviders({
      page: pagination.pageIndex + 1,
      limit: pagination.pageSize,
      ...filters,
    });
  }, [pagination.pageIndex, pagination.pageSize, filters, getAllProviders]);

  const isLoadingPage =
    isLoadingProviders ||
    isFetchingProviders ||
    isLoadingPut ||
    isLoadingPost ||
    isLoadingDelete;

  return {
    selectedRow,
    setSelectedRow,
    openDialog,
    setOpenDialog,
    openAlertDialog,
    setOpenAlertDialog,
    alertProps,
    setAlertProps,
    actionDialog,
    setActionDialog,
    pagination,
    setPagination,
    setFilters,
    dataProviders,
    isLoadingPage,
    updateProviderById,
    createProvider,
    deleteProviderById,
  };
}
