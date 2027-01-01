import { useState, useEffect } from 'react';

import { useGetAllEmployeesFiltersQuery } from '@/api/employeesApi';

import {
  useLazyGetAllPerformanceEvaluationsQuery,
  useUpdatePerformanceEvaluationByIdMutation,
  useCreatePerformanceEvaluationMutation,
  useDeletePerformanceEvaluationByIdMutation,
} from '../api/performanceEvaluationApi';

/**
 * Page state: lazy query trigger, employees catalog, mutations and
 * dialog/alert/pagination state. El efecto de `triggerEvaluations` es
 * la única fuente de verdad para disparar la consulta al backend: se
 * ejecuta al montar y cuando cambian página, tamaño de página o filtros.
 */
export function usePerformanceEvaluationPage() {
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
    triggerEvaluations,
    {
      data: dataEvaluations = { data: [] },
      isLoading: isLoadingEvaluations,
      isFetching: isFetchingEvaluations,
    },
  ] = useLazyGetAllPerformanceEvaluationsQuery();

  const [updateEvaluationById, { isLoading: isLoadingPut }] =
    useUpdatePerformanceEvaluationByIdMutation();

  const [createEvaluation, { isLoading: isLoadingPost }] =
    useCreatePerformanceEvaluationMutation();

  const [deleteEvaluationById, { isLoading: isLoadingDelete }] =
    useDeletePerformanceEvaluationByIdMutation();

  useEffect(() => {
    triggerEvaluations({
      page: pagination.pageIndex + 1,
      limit: pagination.pageSize,
      ...filters,
    });
  }, [pagination.pageIndex, pagination.pageSize, filters, triggerEvaluations]);

  const isLoadingPage =
    isLoadingEvaluations ||
    isLoadingPut ||
    isLoadingPost ||
    isLoadingDelete ||
    isLoadingEmployees ||
    isFetchingEmployees ||
    isFetchingEvaluations;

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
    dataEvaluations,
    dataEmployees,
    isLoadingPage,
    updateEvaluationById,
    createEvaluation,
    deleteEvaluationById,
  };
}
