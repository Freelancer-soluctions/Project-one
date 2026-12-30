import { useState, useEffect } from 'react';

import { useGetAllProvidersFiltersQuery } from '@/api/providersAPI';
import { useQueryData } from '@/hooks/useQueryData';
import { useLoadingState } from '@/hooks/useLoadingState';

import {
  useLazyGetAllExpensesQuery,
  useUpdateExpenseByIdMutation,
  useCreateExpenseMutation,
  useDeleteExpenseByIdMutation,
} from '../api/expensesApi';

/**
 * Page state: lazy query trigger, mutations and dialog/alert/pagination
 * state. El efecto de `triggerExpenses` es la única fuente de verdad
 * para disparar la consulta al backend.
 */
export function useExpensesPage() {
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

  const [triggerExpenses, queryState] = useLazyGetAllExpensesQuery();
  const {
    data: dataExpenses,
    isLoading,
    isFetching,
  } = useQueryData(queryState);
  const { isLoading: isLoadingExpenses, isFetching: isFetchingExpenses } =
    useLoadingState([{ isLoading, isFetching }]);

  const [updateExpenseById, { isLoading: isLoadingPut }] =
    useUpdateExpenseByIdMutation();

  const [createExpense, { isLoading: isLoadingPost }] =
    useCreateExpenseMutation();

  const [deleteExpenseById, { isLoading: isLoadingDelete }] =
    useDeleteExpenseByIdMutation();

  const { data: dataProviders } = useGetAllProvidersFiltersQuery();

  /**
   * Este efecto es la única fuente de verdad para disparar la consulta
   * al backend: se ejecuta al montar y cuando cambian página, tamaño de
   * página o filtros. No hay llamadas manuales desde handlers para
   * evitar duplicación de lógica y estados inconsistentes.
   */
  useEffect(() => {
    triggerExpenses({
      page: pagination.pageIndex + 1,
      limit: pagination.pageSize,
      ...filters,
    });
  }, [pagination.pageIndex, pagination.pageSize, filters, triggerExpenses]);

  const isLoadingPage =
    isLoadingExpenses ||
    isFetchingExpenses ||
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
    dataExpenses,
    dataProviders,
    isLoadingPage,
    updateExpenseById,
    createExpense,
    deleteExpenseById,
  };
}
