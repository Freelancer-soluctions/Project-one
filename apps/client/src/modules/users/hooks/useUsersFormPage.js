import { useState, useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router';

import {
  useUpdateUserByIdMutation,
  useDeleteUserByIdMutation,
  useGetAllUsersStatusQuery,
  useGetAllUsersRolQuery,
  useGetAllUserPermitsQuery,
} from '@/api/usersApi';

/**
 * Page state: catalogs, mutations and alert state for the user edit
 * form. The selected row comes from the router location state.
 */
export function useUsersFormPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [openAlertDialog, setOpenAlertDialog] = useState(false);
  const [alertProps, setAlertProps] = useState({});

  const selectedRow = useMemo(() => {
    return location.state?.row ?? null;
  }, [location.state?.row]);

  const [updateUserById, { isLoading: isLoadingPut }] =
    useUpdateUserByIdMutation();

  const {
    data: dataUsersStatus = { data: [] },
    isLoading: isLoadingStatus,
    isFetching: isFetchingStatus,
  } = useGetAllUsersStatusQuery();

  const { data: dataUserPermits = { data: [] } } = useGetAllUserPermitsQuery();

  const [deleteUserById, { isLoading: isLoadingDelete }] =
    useDeleteUserByIdMutation();

  const {
    data: dataUsersRol = { data: [] },
    isLoading: isLoadingRol,
    isFetching: isFetchingRol,
  } = useGetAllUsersRolQuery();

  const isLoadingPage =
    isLoadingPut ||
    isLoadingDelete ||
    isLoadingStatus ||
    isLoadingRol ||
    isFetchingRol ||
    isFetchingStatus;

  return {
    navigate,
    selectedRow,
    openAlertDialog,
    setOpenAlertDialog,
    alertProps,
    setAlertProps,
    dataUsersStatus,
    dataUserPermits,
    dataUsersRol,
    isLoadingPage,
    updateUserById,
    deleteUserById,
  };
}
