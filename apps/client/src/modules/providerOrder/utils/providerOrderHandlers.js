import {
  buildConfirmDeleteAlertProps,
  buildConvertedAlertProps,
  buildDeletedAlertProps,
  buildSuccessAlertProps,
} from './alertProps';

/** Filter setter that also resets pagination to the first page. */
export const makeFilterHandlers = ({ setPagination, setFilters }) => ({
  handleSubmitFilters: (data) => {
    setPagination((prev) => ({ ...prev, pageIndex: 0 }));
    setFilters(data);
  },
});

/** Save handler: create or update, then show the success alert. */
export const makeSaveHandler =
  ({
    t,
    updateProviderOrderById,
    createProviderOrder,
    setAlertProps,
    setOpenAlertDialog,
    setOpenDialog,
  }) =>
  async (result) => {
    try {
      if (result?.id) {
        await updateProviderOrderById({
          id: result.id,
          data: result.body,
        }).unwrap();
      } else {
        await createProviderOrder(result).unwrap();
      }

      setAlertProps(
        buildSuccessAlertProps({ t, isEdit: !!result?.id, setOpenDialog })
      );
      setOpenAlertDialog(true);
    } catch (err) {
      console.error('Error:', err);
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
    setActionDialog(t('add_provider_order'));
    setOpenDialog(true);
  },
  handleEditDialog: (row) => {
    setActionDialog(t('edit_provider_order'));
    setOpenDialog(true);
    setSelectedRow(row);
  },
  handleCloseDialog: () => {
    setSelectedRow({});
    setOpenDialog(false);
  },
});

/** Converts an order into a purchase and shows the success alert. */
export const makeConvertHandler =
  ({
    t,
    convertProviderOrderToPurchase,
    setAlertProps,
    setOpenAlertDialog,
    setOpenDialog,
  }) =>
  async (id) => {
    try {
      await convertProviderOrderToPurchase(id).unwrap();

      setAlertProps(buildConvertedAlertProps({ t, setOpenDialog }));
      setOpenAlertDialog(true);
    } catch (err) {
      console.error('Error converting:', err);
    }
  };

/** Delete-confirmation handler for a provider order. */
export const makeDeleteHandler =
  ({
    t,
    deleteProviderOrderById,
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
              await deleteProviderOrderById(id).unwrap();

              setAlertProps(buildDeletedAlertProps({ t, setOpenDialog }));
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
