import { useState, useEffect } from 'react';

import { useGetAllEmployeesFiltersQuery } from '@/api/employeesApi';

import {
  useLazyGetAllPayrollQuery,
  useUpdatePayrollByIdMutation,
  useCreatePayrollMutation,
  useDeletePayrollByIdMutation,
} from '../api/payrollApi';

/**
 * Page state: lazy query trigger, employees catalog, mutations and
 * dialog/alert/pagination state. El efecto de `triggerPayroll` es la
 * única fuente de verdad para disparar la consulta al backend: se
 * ejecuta al montar y cuando cambian página, tamaño de página o filtros.
 */
export function usePayrollPage() {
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

  const {
    data: dataEmployees = { data: [] },
    isLoading: isLoadingEmployees,
    isFetching: isFetchingEmployees,
  } = useGetAllEmployeesFiltersQuery();

  const [
    triggerPayroll,
    {
      data: dataPayroll = { data: [] },
      isLoading: isLoadingPayroll,
      isFetching: isFetchingPayroll,
    },
  ] = useLazyGetAllPayrollQuery();

  const [updatePayrollById, { isLoading: isLoadingPut }] =
    useUpdatePayrollByIdMutation();

  const [createPayroll, { isLoading: isLoadingPost }] =
    useCreatePayrollMutation();

  const [deletePayrollById, { isLoading: isLoadingDelete }] =
    useDeletePayrollByIdMutation();

  useEffect(() => {
    triggerPayroll({
      page: pagination.pageIndex + 1,
      limit: pagination.pageSize,
      ...filters,
    });
  }, [pagination.pageIndex, pagination.pageSize, filters, triggerPayroll]);

  const isLoadingPage =
    isLoadingPayroll ||
    isLoadingPut ||
    isLoadingPost ||
    isLoadingDelete ||
    isLoadingEmployees ||
    isFetchingEmployees ||
    isFetchingPayroll;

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
    dataPayroll,
    dataEmployees,
    isLoadingPage,
    updatePayrollById,
    createPayroll,
    deletePayrollById,
  };
}
