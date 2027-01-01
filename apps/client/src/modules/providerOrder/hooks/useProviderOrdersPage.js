import { useState, useEffect } from 'react';

import {
  useLazyGetAllProviderOrdersQuery,
  useUpdateProviderOrderByIdMutation,
  useCreateProviderOrderMutation,
  useDeleteProviderOrderByIdMutation,
  useConvertProviderOrderToPurchaseMutation,
} from '../api/providerOrderApi';

/**
 * Page state: lazy query, mutations, dialog/alert state and pagination.
 * El efecto de `triggerProviderOrders` es la única fuente de verdad para
 * disparar la consulta: se ejecuta al montar y cuando cambian página o
 * filtros.
 */
export function useProviderOrdersPage() {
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
    triggerProviderOrders,
    {
      data: dataProviderOrders = { data: { dataList: [], total: 0 } },
      isLoading: isLoadingProviderOrders,
      isFetching: isFetchingProviderOrders,
    },
  ] = useLazyGetAllProviderOrdersQuery();

  useEffect(() => {
    triggerProviderOrders({
      page: pagination.pageIndex + 1,
      limit: pagination.pageSize,
      ...filters,
    });
  }, [
    pagination.pageIndex,
    pagination.pageSize,
    filters,
    triggerProviderOrders,
  ]);

  const [updateProviderOrderById, { isLoading: isLoadingPut }] =
    useUpdateProviderOrderByIdMutation();

  const [createProviderOrder, { isLoading: isLoadingPost }] =
    useCreateProviderOrderMutation();

  const [deleteProviderOrderById, { isLoading: isLoadingDelete }] =
    useDeleteProviderOrderByIdMutation();

  const [convertProviderOrderToPurchase, { isLoading: isLoadingConvert }] =
    useConvertProviderOrderToPurchaseMutation();

  const isLoadingPage =
    isLoadingProviderOrders ||
    isLoadingPut ||
    isLoadingPost ||
    isLoadingDelete ||
    isLoadingConvert ||
    isFetchingProviderOrders;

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
    dataProviderOrders,
    isLoadingPage,
    updateProviderOrderById,
    createProviderOrder,
    deleteProviderOrderById,
    convertProviderOrderToPurchase,
  };
}
