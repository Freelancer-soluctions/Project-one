import {
  buildConfirmDeleteAlertProps,
  buildDeleteErrorAlertProps,
  buildDeletedAlertProps,
  buildErrorAlertProps,
  buildSuccessAlertProps,
} from './alertProps';

/** Filter setter that also resets pagination to the first page. */
export const makeFilterHandlers = ({ setPagination, setFilters }) => ({
  /**
   * Al aplicar nuevos filtros:
   * - Se resetea la página a la primera (pageIndex = 0)
   * - Se actualiza el estado de filtros
   *
   * No se llama directamente al backend aquí.
   * El cambio de estado dispara el useEffect, manteniendo
   * un flujo reactivo y predecible.
   */
  handleSubmitFilters: (newFilters) => {
    setPagination((prev) => ({
      ...prev,
      pageIndex: 0,
    }));

    setFilters(newFilters);
  },
});

/** Save handler: create or update, then show success/error alert. */
export const makeSaveHandler =
  ({
    t,
    updateExpenseById,
    createExpense,
    setAlertProps,
    setOpenAlertDialog,
    setOpenDialog,
  }) =>
  async (result) => {
    try {
      if (result?.id) {
        // edit → result = { id, body } with only changed fields
        await updateExpenseById({ id: result.id, data: result.body }).unwrap();
      } else {
        // create → result = { description, total, category }
        await createExpense(result).unwrap();
      }

      setAlertProps(
        buildSuccessAlertProps({ t, isEdit: !!result?.id, setOpenDialog })
      );
      setOpenAlertDialog(true);
    } catch (err) {
      setAlertProps(buildErrorAlertProps({ t, err }));
      setOpenAlertDialog(true);
    }
  };

/** Dialog open/close/edit handlers. */
export const makeDialogHandlers = ({
  t,
  setOpenDialog,
  setActionDialog,
  setSelectedRow,
}) => ({
  handleAddDialog: () => {
    setActionDialog(t('add_expense'));
    setOpenDialog(true);
  },
  handleEditDialog: (row) => {
    setActionDialog(t('edit_expense'));
    setOpenDialog(true);
    setSelectedRow(row);
  },
  handleCloseDialog: () => {
    setSelectedRow({});
    setOpenDialog(false);
  },
});

/** Delete-confirmation handler for an expense record. */
export const makeDeleteHandler =
  ({
    t,
    deleteExpenseById,
    setAlertProps,
    setOpenAlertDialog,
    setOpenDialog,
  }) =>
  async (id) => {
    try {
      setAlertProps(
        buildConfirmDeleteAlertProps({
          t,
          onDelete: async () => {
            try {
              await deleteExpenseById(id).unwrap();

              setAlertProps(buildDeletedAlertProps({ t, setOpenDialog }));
              setOpenAlertDialog(true);
            } catch (err) {
              console.error('Error deleting:', err);
              setAlertProps(buildDeleteErrorAlertProps({ t, err }));
              setOpenAlertDialog(true);
            }
          },
        })
      );
      setOpenAlertDialog(true);
    } catch (err) {
      console.error('Error preparing delete confirmation:', err);
    }
  };
