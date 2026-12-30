import { useState, useEffect } from 'react';

import { useGetAllProductsFiltersQuery } from '@/api/productsAPI';
import { useGetAllWarehousesFiltersQuery } from '@/api/warehouseAPI';

import {
  useLazyGetAllInventoryMovementsQuery,
  useUpdateInventoryMovementByIdMutation,
  useCreateInventoryMovementMutation,
  useDeleteInventoryMovementByIdMutation,
} from '../api/inventoryMovementAPI';

/**
 * Page state: lazy query trigger, products/warehouses catalogs,
 * mutations and dialog/alert/pagination state. El efecto de
 * `triggerMovements` es la única fuente de verdad para disparar la
 * consulta al backend: se ejecuta al montar y cuando cambian página,
 * tamaño de página o filtros.
 */
export function useInventoryMovementPage() {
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
    triggerMovements,
    {
      data: dataInventoryMovements = { data: [] },
      isLoading: isLoadingInventoryMovements,
      isFetching: isFetchingInventoryMovements,
    },
  ] = useLazyGetAllInventoryMovementsQuery();

  const {
    data: dataProducts = { data: [] },
    isLoading: isLoadingProducts,
    isFetching: isFetchingProducts,
  } = useGetAllProductsFiltersQuery();

  const {
    data: dataWarehouses = { data: [] },
    isLoading: isLoadingWarehouses,
    isFetching: isFetchingWarehouses,
  } = useGetAllWarehousesFiltersQuery();

  const [updateInventoryMovementById, { isLoading: isLoadingPut }] =
    useUpdateInventoryMovementByIdMutation();

  const [createInventoryMovement, { isLoading: isLoadingPost }] =
    useCreateInventoryMovementMutation();

  const [deleteInventoryMovementById, { isLoading: isLoadingDelete }] =
    useDeleteInventoryMovementByIdMutation();

  /**
   * Este efecto es la única fuente de verdad para disparar
   * la consulta al backend. Se ejecuta al montar y cuando
   * cambian página, tamaño de página o filtros.
   */
  useEffect(() => {
    triggerMovements({
      page: pagination.pageIndex + 1,
      limit: pagination.pageSize,
      ...filters,
    });
  }, [pagination.pageIndex, pagination.pageSize, filters, triggerMovements]);

  const isLoadingPage =
    isLoadingInventoryMovements ||
    isLoadingPut ||
    isLoadingPost ||
    isLoadingProducts ||
    isLoadingDelete ||
    isLoadingWarehouses ||
    isFetchingInventoryMovements ||
    isFetchingWarehouses ||
    isFetchingProducts;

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
    dataInventoryMovements,
    dataProducts,
    dataWarehouses,
    isLoadingPage,
    updateInventoryMovementById,
    createInventoryMovement,
    deleteInventoryMovementById,
  };
}
