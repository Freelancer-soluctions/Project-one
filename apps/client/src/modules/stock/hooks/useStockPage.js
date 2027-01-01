import { useState, useEffect } from 'react';
import { useLocation } from 'react-router';

import {
  useLazyGetAllStockQuery,
  useUpdateStockByIdMutation,
  useCreateStockMutation,
  useDeleteStockByIdMutation,
} from '@/api/stockAPI';
import { useGetAllProductsFiltersQuery } from '@/api/productsAPI';
import { useGetAllWarehousesFiltersQuery } from '@/api/warehouseAPI';

/**
 * Page state: lazy query trigger, products/warehouses catalogs,
 * mutations and dialog/alert/pagination state. El efecto de
 * `triggerStock` es la única fuente de verdad para disparar la consulta
 * al backend: se ejecuta al montar y cuando cambian página, tamaño de
 * página o filtros.
 */
export function useStockPage() {
  const [selectedRow, setSelectedRow] = useState({});
  const [openDialog, setOpenDialog] = useState(false);
  const [openAlertDialog, setOpenAlertDialog] = useState(false);
  const [alertProps, setAlertProps] = useState({});
  const [actionDialog, setActionDialog] = useState('');
  const location = useLocation();
  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: 20,
  });
  const [filters, setFilters] = useState({});

  const [
    triggerStock,
    {
      data: dataStock = { data: [] },
      isLoading: isLoadingStock,
      isFetching: isFetchingStock,
    },
  ] = useLazyGetAllStockQuery();

  const [updateStockById, { isLoading: isLoadingPut }] =
    useUpdateStockByIdMutation();

  const [createStock, { isLoading: isLoadingPost }] = useCreateStockMutation();

  const [deleteStockById, { isLoading: isLoadingDelete }] =
    useDeleteStockByIdMutation();

  const {
    data: dataProducts = { data: [] },
    isLoading: isLoadingProducts,
    isFetching: isFetchingProduct,
  } = useGetAllProductsFiltersQuery();

  const {
    data: dataWarehouses = { data: [] },
    isLoading: isLoadingWarehouses,
    isFetching: isFetchingWarehouse,
  } = useGetAllWarehousesFiltersQuery();

  useEffect(() => {
    if (location.state?.filter) {
      triggerStock({ ...location.state.filter });
    }
  }, [location.state?.filter, triggerStock]);

  useEffect(() => {
    triggerStock({
      page: pagination.pageIndex + 1,
      limit: pagination.pageSize,
      ...filters,
    });
  }, [pagination.pageIndex, pagination.pageSize, filters, triggerStock]);

  const isLoadingPage =
    isLoadingStock ||
    isLoadingPut ||
    isLoadingPost ||
    isLoadingDelete ||
    isFetchingStock ||
    isFetchingProduct ||
    isFetchingWarehouse ||
    isLoadingProducts ||
    isLoadingWarehouses;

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
    dataStock,
    dataProducts,
    dataWarehouses,
    isLoadingPage,
    updateStockById,
    createStock,
    deleteStockById,
  };
}
