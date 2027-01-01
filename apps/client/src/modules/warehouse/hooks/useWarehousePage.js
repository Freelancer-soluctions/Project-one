import { useState, useEffect } from 'react';

import {
  useLazyGetAllWarehousesQuery,
  useUpdateWarehouseByIdMutation,
  useCreateWarehouseMutation,
  useDeleteWarehouseByIdMutation,
} from '@/api/warehouseAPI';

/**
 * Page state: lazy query trigger, mutations and dialog/alert/pagination
 * state. El efecto de `triggerWarehouses` es la única fuente de verdad
 * para disparar la consulta al backend: se ejecuta al montar y cuando
 * cambian página, tamaño de página o filtros.
 */
export function useWarehousePage() {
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

  const [
    triggerWarehouses,
    {
      data: dataWarehouse = { data: [] },
      isLoading: isLoadingWarehouse,
      isFetching: isFetchingWarehouse,
    },
  ] = useLazyGetAllWarehousesQuery();

  const [updateWarehouseById, { isLoading: isLoadingPut }] =
    useUpdateWarehouseByIdMutation();

  const [createWarehouse, { isLoading: isLoadingPost }] =
    useCreateWarehouseMutation();

  const [deleteWarehouseById, { isLoading: isLoadingDelete }] =
    useDeleteWarehouseByIdMutation();

  /**
   * Este efecto es la única fuente de verdad para disparar
   * la consulta al backend. Se ejecuta al montar y cuando
   * cambian página, tamaño de página o filtros.
   */
  useEffect(() => {
    triggerWarehouses({
      page: pagination.pageIndex + 1,
      limit: pagination.pageSize,
      ...filters,
    });
  }, [pagination.pageIndex, pagination.pageSize, filters, triggerWarehouses]);

  const isLoadingPage =
    isLoadingWarehouse ||
    isLoadingPut ||
    isLoadingPost ||
    isLoadingDelete ||
    isFetchingWarehouse;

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
    dataWarehouse,
    isLoadingPage,
    updateWarehouseById,
    createWarehouse,
    deleteWarehouseById,
  };
}
