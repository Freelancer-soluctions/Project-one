import { useState, useEffect } from 'react';

import {
  useLazyGetAllEmployeesQuery,
  useUpdateEmployeeByIdMutation,
  useCreateEmployeeMutation,
  useDeleteEmployeeByIdMutation,
} from '@/api/employeesApi';
import { useQueryData } from '@/hooks/useQueryData';
import { useLoadingState } from '@/hooks/useLoadingState';

/**
 * Page state: lazy query trigger, mutations and dialog/alert/pagination
 * state. El efecto de `triggerEmployees` es la única fuente de verdad
 * para disparar la consulta al backend: se ejecuta al montar y cuando
 * cambian página, tamaño de página o filtros.
 */
export function useEmployeesPage() {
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

  const [triggerEmployees, queryState] = useLazyGetAllEmployeesQuery();
  const {
    data: dataEmployees,
    isLoading: queryIsLoading,
    isFetching: queryIsFetching,
  } = useQueryData(queryState);
  const { isLoading: isEmployeesLoading, isFetching: isEmployeesFetching } =
    useLoadingState([
      { isLoading: queryIsLoading, isFetching: queryIsFetching },
    ]);

  const [updateEmployeeById, { isLoading: isLoadingPut }] =
    useUpdateEmployeeByIdMutation();

  const [createEmployee, { isLoading: isLoadingPost }] =
    useCreateEmployeeMutation();

  const [deleteEmployeeById, { isLoading: isLoadingDelete }] =
    useDeleteEmployeeByIdMutation();

  /**
   * Este efecto es la única fuente de verdad para disparar
   * la consulta al backend. Se ejecuta al montar y cuando
   * cambian página, tamaño de página o filtros.
   */
  useEffect(() => {
    triggerEmployees({
      page: pagination.pageIndex + 1,
      limit: pagination.pageSize,
      ...filters,
    });
  }, [pagination.pageIndex, pagination.pageSize, filters, triggerEmployees]);

  const isLoadingPage =
    isEmployeesLoading ||
    isEmployeesFetching ||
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
    dataEmployees,
    isLoadingPage,
    updateEmployeeById,
    createEmployee,
    deleteEmployeeById,
  };
}
