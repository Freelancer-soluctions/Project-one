import { useState, useEffect } from 'react';

import { useGetAllEmployeesFiltersQuery } from '@/api/employeesApi';
import { useQueryData } from '@/hooks/useQueryData';
import { useLoadingState } from '@/hooks/useLoadingState';

import {
  useLazyGetAllAttendanceQuery,
  useUpdateAttendanceByIdMutation,
  useCreateAttendanceMutation,
  useDeleteAttendanceByIdMutation,
} from '../api/attendanceApi';

/**
 * Page state: lazy query trigger, mutations and dialog/alert/pagination
 * state. El efecto de `triggerAttendance` es la única fuente de verdad
 * para disparar la consulta al backend: se ejecuta al montar y cuando
 * cambian página, tamaño de página o filtros.
 */
export function useAttendancePage() {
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

  const [triggerAttendance, queryStateAttendance] =
    useLazyGetAllAttendanceQuery();
  const {
    data: dataAttendance = [],
    isLoading: isLoadingAtt,
    isFetching: isFetchingAtt,
  } = useQueryData(queryStateAttendance);

  const {
    data: dataEmployees = [],
    isLoading: isLoadingEmp,
    isFetching: isFetchingEmp,
  } = useQueryData(useGetAllEmployeesFiltersQuery());

  const { isLoading: isLoadingAny, isFetching: isFetchingAny } =
    useLoadingState([
      { isLoading: isLoadingAtt, isFetching: isFetchingAtt },
      { isLoading: isLoadingEmp, isFetching: isFetchingEmp },
    ]);

  const [updateAttendanceById, { isLoading: isLoadingPut }] =
    useUpdateAttendanceByIdMutation();

  const [createAttendance, { isLoading: isLoadingPost }] =
    useCreateAttendanceMutation();

  const [deleteAttendanceById, { isLoading: isLoadingDelete }] =
    useDeleteAttendanceByIdMutation();

  useEffect(() => {
    triggerAttendance({
      page: pagination.pageIndex + 1,
      limit: pagination.pageSize,
      ...filters,
    });
  }, [pagination.pageIndex, pagination.pageSize, filters, triggerAttendance]);

  const isLoadingPage =
    isLoadingAny ||
    isFetchingAny ||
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
    dataAttendance,
    dataEmployees,
    isLoadingPage,
    updateAttendanceById,
    createAttendance,
    deleteAttendanceById,
  };
}
