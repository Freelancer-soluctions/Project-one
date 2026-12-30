import { useState, useEffect } from 'react';

import {
  useLazyGetAllClientOrderQuery,
  useUpdateClientOrderByIdMutation,
  useCreateClientOrderMutation,
  useDeleteClientOrderByIdMutation,
  useConvertClientOrderToSaleMutation,
} from '../api/clientOrderApi';

/**
 * Page state: lazy query trigger, mutations and dialog/alert/pagination
 * state. El efecto de `getAllClientOrder` es la única fuente de verdad
 * para disparar la consulta al backend: se ejecuta al montar y cuando
 * cambian página, tamaño de página o filtros.
 */
export function useClientOrderPage() {
  const [selectedRow, setSelectedRow] = useState({});
  const [openDialog, setOpenDialog] = useState(false);
  const [openAlertDialog, setOpenAlertDialog] = useState(false);
  const [alertProps, setAlertProps] = useState({});
  const [actionDialog, setActionDialog] = useState('');
  const [filters, setFilters] = useState({});
  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: 20,
  });

  const [
    getAllClientOrder,
    {
      data: dataClientOrder = { data: [] },
      isLoading: isLoadingClientOrder,
      isFetching: isFetchingClientOrder,
    },
  ] = useLazyGetAllClientOrderQuery();

  const [updateClientOrderById, { isLoading: isLoadingPut }] =
    useUpdateClientOrderByIdMutation();

  const [createClientOrder, { isLoading: isLoadingPost }] =
    useCreateClientOrderMutation();

  const [deleteClientOrderById, { isLoading: isLoadingDelete }] =
    useDeleteClientOrderByIdMutation();

  const [convertClientOrderToSale, { isLoading: isLoadingConvert }] =
    useConvertClientOrderToSaleMutation();

  /**
   * Este efecto es la única fuente de verdad para disparar
   * la consulta al backend. Se ejecuta al montar y cuando
   * cambian página, tamaño de página o filtros.
   */
  useEffect(() => {
    getAllClientOrder({
      page: pagination.pageIndex + 1,
      limit: pagination.pageSize,
      ...filters,
    });
  }, [pagination.pageIndex, pagination.pageSize, filters, getAllClientOrder]);

  const isLoadingPage =
    isLoadingClientOrder ||
    isFetchingClientOrder ||
    isLoadingPut ||
    isLoadingPost ||
    isLoadingDelete ||
    isLoadingConvert;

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
    dataClientOrder,
    isLoadingPage,
    updateClientOrderById,
    createClientOrder,
    deleteClientOrderById,
    convertClientOrderToSale,
  };
}
