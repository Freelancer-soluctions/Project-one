import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router';

import { useGetAllProductsFiltersQuery } from '@/api/productsAPI';
import { useGetAllProvidersFiltersQuery } from '@/api/providersAPI';
import { useLoadingState } from '@/hooks/useLoadingState';

import {
  useLazyGetAllPurchasesQuery,
  useUpdatePurchaseByIdMutation,
  useUpdatePurchaseStatusMutation,
  useCreatePurchaseMutation,
  useDeletePurchaseByIdMutation,
  useDeletePurchaseDetailByIdMutation,
} from '../api/purchaseAPI';
import { EMPTY_DETAILS } from '../utils/constants';

/**
 * Queries the purchases list and the providers/products catalogs.
 * El efecto de `triggerPurchases` es la única fuente de verdad para
 * disparar la consulta al backend.
 */
function usePurchaseQueries({ pagination, filters }) {
  const [
    triggerPurchases,
    {
      data: dataPurchases = { data: [] },
      isLoading: isLoadingPurchases,
      isFetching: isFetchingPurchases,
    },
  ] = useLazyGetAllPurchasesQuery();

  const {
    data: dataProviders = { data: [] },
    isLoading: isLoadingProviders,
    isFetching: isFetchingProviders,
  } = useGetAllProvidersFiltersQuery();

  const {
    data: dataProducts = { data: [] },
    isLoading: isLoadingProducts,
    isFetching: isFetchingProducts,
  } = useGetAllProductsFiltersQuery();

  useEffect(() => {
    triggerPurchases({
      page: pagination.pageIndex + 1,
      limit: pagination.pageSize,
      ...filters,
    });
  }, [pagination.pageIndex, pagination.pageSize, filters, triggerPurchases]);

  const { isLoading: isLoadingQueries, isFetching: isFetchingQueries } =
    useLoadingState([
      { isLoading: isLoadingPurchases, isFetching: isFetchingPurchases },
      { isLoading: isLoadingProviders, isFetching: isFetchingProviders },
      { isLoading: isLoadingProducts, isFetching: isFetchingProducts },
    ]);

  return {
    dataPurchases,
    dataProviders,
    dataProducts,
    isLoadingQueries,
    isFetchingQueries,
  };
}

/**
 * Page state: lazy query trigger, providers/products catalogs,
 * mutations, purchase details list and dialog/alert/pagination state.
 */
export function usePurchasePage() {
  const navigate = useNavigate();
  const [selectedRow, setSelectedRow] = useState({});
  const [openDialog, setOpenDialog] = useState(false);
  const [openAlertDialog, setOpenAlertDialog] = useState(false);
  const [alertProps, setAlertProps] = useState({});
  const [actionDialog, setActionDialog] = useState('');
  const [details, setDetails] = useState(EMPTY_DETAILS);
  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: 20,
  });
  const [filters, setFilters] = useState({});

  const [updatePurchaseById, { isLoading: isLoadingPut }] =
    useUpdatePurchaseByIdMutation();

  const [updatePurchaseStatus, { isLoading: isLoadingStatus }] =
    useUpdatePurchaseStatusMutation();

  const [createPurchase, { isLoading: isLoadingPost }] =
    useCreatePurchaseMutation();

  const [deletePurchaseById, { isLoading: isLoadingDelete }] =
    useDeletePurchaseByIdMutation();

  const [deletePurchaseDetailById, { isLoading: isLoadingDeleteDetail }] =
    useDeletePurchaseDetailByIdMutation();

  const {
    dataPurchases,
    dataProviders,
    dataProducts,
    isLoadingQueries,
    isFetchingQueries,
  } = usePurchaseQueries({ pagination, filters });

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
    dataPurchases,
    dataProviders,
    dataProducts,
    isLoadingPage,
    isSavingStatus: isLoadingPut || isLoadingStatus,
    updatePurchaseById,
    updatePurchaseStatus,
    createPurchase,
    deletePurchaseById,
    deletePurchaseDetailById,
  };
}
