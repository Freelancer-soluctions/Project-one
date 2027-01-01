import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router';

import {
  useLazyGetAllUsersQuery,
  useGetAllUsersStatusQuery,
  useGetAllUsersRolQuery,
} from '@/api/usersApi';

/**
 * Page state: lazy query trigger, status/role catalogs and
 * filters/pagination state. El efecto de `getAllUsers` es la única
 * fuente de verdad para disparar la consulta al backend.
 */
export function useUsersPage() {
  const navigate = useNavigate();
  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: 20,
  });
  const [filters, setFilters] = useState({});

  const [
    getAllUsers,
    {
      data: dataUsers = { data: [] },
      isLoading: isLoadingUsers,
      isFetching: isFetchingUsers,
    },
  ] = useLazyGetAllUsersQuery();

  const {
    data: dataUsersStatus = { data: [] },
    isLoading: isLoadingStatus,
    isFetching: isFetchingStatus,
  } = useGetAllUsersStatusQuery();

  const {
    data: dataUsersRol = { data: [] },
    isLoading: isLoadingRol,
    isFetching: isFetchingRol,
  } = useGetAllUsersRolQuery();

  useEffect(() => {
    getAllUsers({
      page: pagination.pageIndex + 1,
      limit: pagination.pageSize,
      ...filters,
    });
  }, [pagination.pageIndex, pagination.pageSize, filters, getAllUsers]);

  const isLoadingPage =
    isLoadingUsers ||
    isFetchingUsers ||
    isLoadingStatus ||
    isFetchingStatus ||
    isLoadingRol ||
    isFetchingRol;

  return {
    navigate,
    pagination,
    setPagination,
    setFilters,
    dataUsers,
    dataUsersStatus,
    dataUsersRol,
    isLoadingPage,
  };
}
