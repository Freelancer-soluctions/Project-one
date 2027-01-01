import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router';

import { useGetAllProductsFiltersQuery } from '@/api/productsAPI';
import { useGetAllClientsFiltersQuery } from '@/api/clientsApi';
import { useLoadingState } from '@/hooks/useLoadingState';

import {
  useLazyGetAllSalesQuery,
  useUpdateSaleByIdMutation,
  useUpdateSaleStatusMutation,
  useCreateSaleMutation,
  useDeleteSaleByIdMutation,
  useDeleteSaleDetailByIdMutation,
} from '../api/salesAPI';
import { EMPTY_DETAILS } from '../utils/constants';

/**
 * Queries the sales list and the clients/products catalogs. El efecto
 * de `triggerSales` es la única fuente de verdad para disparar la
 * consulta al backend.
 */
function useSalesQueries({ pagination, filters }) {
  const [
    triggerSales,
    {
      data: dataSales = { data: [] },
      isLoading: isLoadingSales,
      isFetching: isFetchingSales,
    },
  ] = useLazyGetAllSalesQuery();

  const {
    data: dataClients = { data: [] },
    isLoading: isLoadingClients,
    isFetching: isFetchingClients,
  } = useGetAllClientsFiltersQuery();

  const {
    data: dataProducts = { data: [] },
    isLoading: isLoadingProducts,
    isFetching: isFetchingProducts,
  } = useGetAllProductsFiltersQuery();

  useEffect(() => {
    triggerSales({
      page: pagination.pageIndex + 1,
      limit: pagination.pageSize,
      ...filters,
    });
  }, [pagination.pageIndex, pagination.pageSize, filters, triggerSales]);

  const { isLoading: isLoadingQueries, isFetching: isFetchingQueries } =
    useLoadingState([
      { isLoading: isLoadingSales, isFetching: isFetchingSales },
      { isLoading: isLoadingClients, isFetching: isFetchingClients },
      { isLoading: isLoadingProducts, isFetching: isFetchingProducts },
    ]);

  return {
    dataSales,
    dataClients,
    dataProducts,
    isLoadingQueries,
    isFetchingQueries,
  };
}

/**
 * Page state: lazy query trigger, clients/products catalogs,
 * mutations, sale details list and dialog/alert/pagination state.
 */
export function useSalesPage() {
  const navigate = useNavigate();
  const [selectedRow, setSelectedRow] = useState({});
  const [openDialog, setOpenDialog] = useState(false);
  const [openAlertDialog, setOpenAlertDialog] = useState(false);
  const [alertProps, setAlertProps] = useState({});
  const [actionDialog, setActionDialog] = useState('');
  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: 20,
  });
  const [details, setDetails] = useState(EMPTY_DETAILS);
  const [filters, setFilters] = useState({});

  const [updateSaleById, { isLoading: isLoadingPut }] =
    useUpdateSaleByIdMutation();

  const [updateSaleStatus, { isLoading: isLoadingStatus }] =
    useUpdateSaleStatusMutation();

  const [createSale, { isLoading: isLoadingPost }] = useCreateSaleMutation();

  const [deleteSaleById, { isLoading: isLoadingDelete }] =
    useDeleteSaleByIdMutation();

  const [deleteSaleDetailById, { isLoading: isLoadingDeleteDetail }] =
    useDeleteSaleDetailByIdMutation();

  const {
    dataSales,
    dataClients,
    dataProducts,
    isLoadingQueries,
    isFetchingQueries,
  } = useSalesQueries({ pagination, filters });

  const isLoadingPage =
    isLoadingQueries ||
    isFetchingQueries ||
    isLoadingPut ||
    isLoadingPost ||
    isLoadingDelete ||
    isLoadingDeleteDetail ||
    isLoadingStatus;

  return {
    navigate,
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
    details,
    setDetails,
    pagination,
    setPagination,
    setFilters,
    dataSales,
    dataClients,
    dataProducts,
    isLoadingPage,
    isSavingStatus: isLoadingPut || isLoadingStatus,
    updateSaleById,
    updateSaleStatus,
    createSale,
    deleteSaleById,
    deleteSaleDetailById,
  };
}
