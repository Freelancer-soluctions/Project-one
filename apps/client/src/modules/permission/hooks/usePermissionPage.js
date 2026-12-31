import { useState, useEffect } from 'react';

import { useGetApprovalAccessQuery } from '@/api/vacationApi';
import { useGetAllEmployeesFiltersQuery } from '@/api/employeesApi';

import {
  useLazyGetAllPermissionsQuery,
  useUpdatePermissionByIdMutation,
  useCreatePermissionMutation,
  useDeletePermissionByIdMutation,
} from '../api/permissionApi';

/**
 * Page state: lazy query trigger, employees catalog, approval access,
 * mutations and dialog/alert/pagination state. El efecto de
 * `triggerPermissions` es la única fuente de verdad para disparar la
 * consulta al backend: se ejecuta al montar y cuando cambian página,
 * tamaño de página o filtros.
 */
export function usePermissionPage() {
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

  const { data: approvalAccess } = useGetApprovalAccessQuery();

  const [
    triggerPermissions,
    {
      data: dataPermissions = { data: [] },
      isLoading: isLoadingPermissions,
      isFetching: isFetchingPermissions,
    },
  ] = useLazyGetAllPermissionsQuery();

  const [updatePermissionById, { isLoading: isLoadingPut }] =
    useUpdatePermissionByIdMutation();

  const [createPermission, { isLoading: isLoadingPost }] =
    useCreatePermissionMutation();

  const [deletePermissionById, { isLoading: isLoadingDelete }] =
    useDeletePermissionByIdMutation();

  useEffect(() => {
    triggerPermissions({
      page: pagination.pageIndex + 1,
      limit: pagination.pageSize,
      ...filters,
    });
  }, [pagination.pageIndex, pagination.pageSize, filters, triggerPermissions]);

  const isLoadingPage =
    isLoadingPermissions ||
    isLoadingPut ||
    isLoadingPost ||
    isLoadingDelete ||
    isLoadingEmployees ||
    isFetchingEmployees ||
    isFetchingPermissions;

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
    dataPermissions,
    dataEmployees,
    approvalAccess,
    isLoadingPage,
    updatePermissionById,
    createPermission,
    deletePermissionById,
  };
}
