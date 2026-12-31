import { useState, useEffect } from 'react';

import {
  useLazyGetAllNewsQuery,
  useGetAllNewsStatusQuery,
  useUpdateNewByIdMutation,
  useCreateNewMutation,
  useDeleteNewByIdMutation,
} from '../api/newsAPI';

/**
 * Page state: query trigger, mutations and dialog/alert/pagination state.
 *
 * El efecto de `trigger` es la única fuente de verdad para disparar
 * la consulta al backend: se ejecuta al montar y cuando cambian página,
 * tamaño de página o filtros. No hay llamadas manuales al backend.
 */
export function useNewsPage() {
  const [selectedRow, setSelectedRow] = useState({});
  const [openDialog, setOpenDialog] = useState(false);
  const [actionDialog, setActionDialog] = useState('');
  const [alertProps, setAlertProps] = useState({});
  const [openAlertDialog, setOpenAlertDialog] = useState(false);
  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: 20,
  });
  const [filters, setFilters] = useState({});

  const [trigger, { data: dataNews = { data: [] }, isLoading, isFetching }] =
    useLazyGetAllNewsQuery();

  const {
    data: datastatus,
    isLoading: isLoadingStatus,
    isFetching: isFetchingStatus,
  } = useGetAllNewsStatusQuery();

  const [updateNewById, { isLoading: isLoadingPut }] =
    useUpdateNewByIdMutation();
  const [createNew, { isLoading: isLoadingPost }] = useCreateNewMutation();
  const [deleteNewById, { isLoading: isLoadingDelete }] =
    useDeleteNewByIdMutation();

  useEffect(() => {
    trigger({
      page: pagination.pageIndex + 1,
      limit: pagination.pageSize,
      ...filters,
    });
  }, [pagination.pageIndex, pagination.pageSize, filters, trigger]);

  const isLoadingPage =
    isLoading ||
    isLoadingStatus ||
    isLoadingPut ||
    isLoadingPost ||
    isLoadingDelete ||
    isFetching ||
    isFetchingStatus;

  return {
    selectedRow,
    setSelectedRow,
    openDialog,
    setOpenDialog,
    actionDialog,
    setActionDialog,
    alertProps,
    setAlertProps,
    openAlertDialog,
    setOpenAlertDialog,
    pagination,
    setPagination,
    setFilters,
    dataNews,
    datastatus,
    isLoadingPage,
    updateNewById,
    createNew,
    deleteNewById,
  };
}
