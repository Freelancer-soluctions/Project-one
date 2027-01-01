import { useState, useEffect } from 'react';

import {
  useLazyGetAllClientsQuery,
  useUpdateClientByIdMutation,
  useCreateClientMutation,
  useDeleteClientByIdMutation,
} from '@/api/clientsApi';
import { useQueryData } from '@/hooks/useQueryData';
import { useLoadingState } from '@/hooks/useLoadingState';

/**
 * Page state: lazy query trigger, mutations and dialog/alert/pagination
 * state. El efecto de `triggerClients` es la única fuente de verdad
 * para disparar la consulta al backend: se ejecuta al montar y cuando
 * cambian página, tamaño de página o filtros.
 */
export function useClientsPage() {
  const [selectedRow, setSelectedRow] = useState({});
  const [openDialog, setOpenDialog] = useState(false);
  const [openAlertDialog, setOpenAlertDialog] = useState(false);
  const [alertProps, setAlertProps] = useState({});
  const [actionDialog, setActionDialog] = useState('');
  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: 20,
  });
  const [filters, setFilters] = useState({});

  const [triggerClients, queryState] = useLazyGetAllClientsQuery();
  const { data: dataClients, isLoading, isFetching } = useQueryData(queryState);
  const { isLoading: isLoadingQuery, isFetching: isFetchingQuery } =
    useLoadingState([{ isLoading, isFetching }]);

  const [updateClientById, { isLoading: isLoadingPut }] =
    useUpdateClientByIdMutation();

  const [createClient, { isLoading: isLoadingPost }] =
    useCreateClientMutation();

  const [deleteClientById, { isLoading: isLoadingDelete }] =
    useDeleteClientByIdMutation();

  /**
   * Este efecto es la única fuente de verdad para disparar
   * la consulta al backend. Se ejecuta al montar y cuando
   * cambian página, tamaño de página o filtros.
   */
  useEffect(() => {
    triggerClients({
      page: pagination.pageIndex + 1,
      limit: pagination.pageSize,
      ...filters,
    });
  }, [pagination.pageIndex, pagination.pageSize, filters, triggerClients]);

  const isLoadingPage =
    isLoadingQuery ||
    isFetchingQuery ||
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
    dataClients,
    isLoadingPage,
    updateClientById,
    createClient,
    deleteClientById,
  };
}
