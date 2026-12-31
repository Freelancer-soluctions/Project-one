import {
  buildConfirmDeleteAlertProps,
  buildDeletedAlertProps,
  buildUpdatedAlertProps,
} from './alertProps';

/** Filter setter that also resets pagination to the first page. */
export const makeFilterHandlers = ({ setPagination, setFilters }) => ({
  handleSubmitFilters: (newFilters) => {
    setPagination((prev) => ({
      ...prev,
      pageIndex: 0,
    }));

    setFilters(newFilters);
  },
});

/** Navigation handler to the user edit form. */
export const makeNavigationHandlers = (navigate) => ({
  handleUsersForms: (row) => {
    navigate('/home/userForm', { state: { row } });
  },
});

/** Delete-confirmation handler for a user record. */
export const makeDeleteHandler =
  ({ t, deleteUserById, setAlertProps, setOpenAlertDialog }) =>
  async (id) => {
    try {
      setAlertProps(
        buildConfirmDeleteAlertProps({
          t,
          onDelete: async () => {
            try {
              await deleteUserById(id).unwrap();

              setAlertProps(buildDeletedAlertProps({ t }));
              setOpenAlertDialog(true);
            } catch (err) {
              console.error('Error deleting:', err);
            }
          },
        })
      );
      setOpenAlertDialog(true);
    } catch (err) {
      console.error('Error deleting:', err);
    }
  };

/** Save handler: PATCH the dirty fields of the target user. */
export const makeSaveHandler =
  ({
    t,
    updateUserById,
    selectedRow,
    setAlertProps,
    setOpenAlertDialog,
    navigate,
  }) =>
  async (values) => {
    try {
      const targetUserId = selectedRow?.id;
      if (!targetUserId) {
        console.error('No target user ID available');
        return;
      }

      const { roles, status, selectedPermissions, ...basicFields } = values;

      const cleanFields = Object.fromEntries(
        Object.entries(basicFields).filter(([, v]) => v !== undefined)
      );

      await updateUserById({
        id: targetUserId,
        data: {
          ...cleanFields,
          ...(roles?.id && { roleId: roles.id }),
          ...(status?.id && { statusId: status.id }),
          ...(selectedPermissions && { permissions: selectedPermissions }),
        },
      }).unwrap();

      setAlertProps(buildUpdatedAlertProps({ t, navigate }));
      setOpenAlertDialog(true);
    } catch (err) {
      console.error('Error:', err);
    }
  };
