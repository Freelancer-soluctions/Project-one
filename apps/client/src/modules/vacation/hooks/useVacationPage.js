import { useState, useEffect } from 'react';

import {
  useLazyGetAllVacationsQuery,
  useUpdateVacationByIdMutation,
  useCreateVacationMutation,
  useDeleteVacationByIdMutation,
  useGetApprovalAccessQuery,
} from '@/api/vacationApi';
import { useGetAllEmployeesFiltersQuery } from '@/api/employeesApi';

/**
 * Page state: lazy query trigger, employees catalog, mutations and
 * dialog/alert/pagination state. El efecto de `triggerVacations` es la
 * única fuente de verdad para disparar la consulta al backend: se
 * ejecuta al montar y cuando cambian página, tamaño de página o filtros.
 */
export function useVacationPage() {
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

  // Capacidad de aprobar (RBAC del servidor); habilita las transiciones de estado (task 5.4b).
  const { data: approvalAccess } = useGetApprovalAccessQuery();

  const [
    triggerVacations,
    {
      data: dataVacations = { data: [] },
      isLoading: isLoadingVacations,
      isFetching: isFetchingVacations,
    },
  ] = useLazyGetAllVacationsQuery();

  const [updateVacationById, { isLoading: isLoadingPut }] =
    useUpdateVacationByIdMutation();

  const [createVacation, { isLoading: isLoadingPost }] =
    useCreateVacationMutation();

  const [deleteVacationById, { isLoading: isLoadingDelete }] =
    useDeleteVacationByIdMutation();

  /**
   * Este efecto es la única fuente de verdad para disparar
   * la consulta al backend. Se ejecuta al montar y cuando
   * cambian página, tamaño de página o filtros.
   */
  useEffect(() => {
    triggerVacations({
      page: pagination.pageIndex + 1,
      limit: pagination.pageSize,
      ...filters,
    });
  }, [pagination.pageIndex, pagination.pageSize, filters, triggerVacations]);

  const isLoadingPage =
    isLoadingVacations ||
    isLoadingPut ||
    isLoadingPost ||
    isLoadingDelete ||
    isLoadingEmployees ||
    isFetchingEmployees ||
    isFetchingVacations;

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
    dataVacations,
    dataEmployees,
    approvalAccess,
    isLoadingPage,
    updateVacationById,
    createVacation,
    deleteVacationById,
  };
}
