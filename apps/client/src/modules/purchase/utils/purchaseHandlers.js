import { EMPTY_DETAILS } from './constants';
import {
  buildCancelConfirmAlertProps,
  buildDeleteConfirmAlertProps,
  buildDeletedAlertProps,
  buildErrorAlertProps,
  buildSuccessAlertProps,
  makeStatusAlertHandler,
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

/** Reports a failed request through the alert dialog. */
export const makeErrorAlertHandler =
  ({ t, setAlertProps, setOpenAlertDialog }) =>
  () => {
    setAlertProps(buildErrorAlertProps(t));
    setOpenAlertDialog(true);
  };

/** Save handler: create or update, then show the success alert. */
export const makeSaveHandler =
  ({
    t,
    updatePurchaseById,
    createPurchase,
    setAlertProps,
    setOpenAlertDialog,
    setOpenDialog,
  }) =>
  async (result) => {
    const showError = makeErrorAlertHandler({
      t,
      setAlertProps,
      setOpenAlertDialog,
    });
    try {
      if (result?.id) {
        await updatePurchaseById({ id: result.id, data: result.body }).unwrap();
      } else {
        await createPurchase(result).unwrap();
      }

      setAlertProps(
        buildSuccessAlertProps({ t, isEdit: !!result?.id, setOpenDialog })
      );
      setOpenAlertDialog(true);
    } catch (err) {
      console.error('Error:', err);
      showError();
    }
  };

/**
 * Status/payment handlers for the panel: transitions go through
 * `PATCH /purchases/:id/status` (cancelling asks for confirmation because it
 * reverses stock) and payment edits through `PATCH /purchases/:id`.
 */
export const makeStatusHandlers = ({
  t,
  updatePurchaseStatus,
  updatePurchaseById,
  setAlertProps,
  setOpenAlertDialog,
  setOpenDialog,
}) => {
  const showError = makeErrorAlertHandler({
    t,
    setAlertProps,
    setOpenAlertDialog,
  });
  const showSuccess = makeStatusAlertHandler({
    t,
    setAlertProps,
    setOpenAlertDialog,
    setOpenDialog,
  });

  const runTransition = async (row, nextStatus) => {
    try {
      await updatePurchaseStatus({
        id: row.id,
        data: { status: nextStatus },
      }).unwrap();
      showSuccess('update_status', 'status_updated_successfully');
    } catch (err) {
      console.error('Error updating status:', err);
      showError();
    }
  };

  const handleTransitionStatus = (row, nextStatus) => {
    if (!row?.id || !nextStatus) return;

    if (nextStatus === 'CANCELLED') {
      setAlertProps(
        buildCancelConfirmAlertProps({
          t,
          onConfirm: () => runTransition(row, nextStatus),
        })
      );
      setOpenAlertDialog(true);
      return;
    }

    runTransition(row, nextStatus);
  };

  const handleSavePayment = async (row, payment) => {
    if (!row?.id) return;

    try {
      await updatePurchaseById({ id: row.id, data: payment }).unwrap();
      showSuccess('update_payment', 'payment_updated_successfully');
    } catch (err) {
      console.error('Error saving payment:', err);
      showError();
    }
  };

  return { handleTransitionStatus, handleSavePayment };
};

/** Dialog open/close/edit handlers (details reset on open). */
export const makeDialogHandlers = ({
  t,
  setOpenDialog,
  setActionDialog,
  setSelectedRow,
  setDetails,
}) => ({
  handleAddDialog: () => {
    setActionDialog(t('add_purchase'));
    setOpenDialog(true);
    setDetails(EMPTY_DETAILS);
    setSelectedRow({});
  },
  handleEditDialog: (row) => {
    setActionDialog(t('edit_purchase'));
    setOpenDialog(true);
    setSelectedRow(row);
    setDetails(
      row.details && row.details.length > 0 ? row.details : EMPTY_DETAILS
    );
  },
  handleCloseDialog: () => {
    setOpenDialog(false);
  },
});

/** Delete-confirmation handler for a purchase. */
export const makeDeleteHandler =
  ({
    t,
    deletePurchaseById,
    setAlertProps,
    setOpenAlertDialog,
    setOpenDialog,
  }) =>
  async (id) => {
    try {
      setAlertProps(
        buildDeleteConfirmAlertProps({
          t,
          onDelete: async () => {
            try {
              await deletePurchaseById(id).unwrap();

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

/** Removes the detail at `index` from state. */
export const updateDetails = (setDetails) => (index) => {
  setDetails((prev) => {
    const newDetails = [...prev];
    if (index !== -1) {
      newDetails.splice(index, 1);
    }
    return newDetails;
  });
};

/** Delete-confirmation handler for a purchase detail. */
export const makeRemoveDetailHandler =
  ({
    t,
    deletePurchaseDetailById,
    setDetails,
    setAlertProps,
    setOpenAlertDialog,
    navigate,
  }) =>
  async (index, item) => {
    if (item.id) {
      setAlertProps(
        buildDeleteConfirmAlertProps({
          t,
          onDelete: async () => {
            try {
              await deletePurchaseDetailById(item.id).unwrap();
              updateDetails(setDetails)(index);
              setAlertProps({
                alertTitle: '',
                alertMessage: t('deleted_successfully'),
                cancel: false,
                success: true,
                onSuccess: () => {
                  navigate('/home/products');
                },
                variantSuccess: 'info',
              });
              setOpenAlertDialog(true);
            } catch (err) {
              console.error('Error deleting:', err);
            }
          },
        })
      );
      setOpenAlertDialog(true);
    } else {
      updateDetails(setDetails)(index);
    }
  };

/** Mirrors detail edits into state (marks the row dirty). */
export const makeEditDetailHandler =
  ({ setDetails }) =>
  (index, field, value) => {
    setDetails((prev) =>
      prev.map((detail, i) =>
        i === index ? { ...detail, [field]: value, save: true } : detail
      )
    );
  };

/** Add a new empty detail row. */
export const makeAddDetailHandler =
  ({ setDetails }) =>
  () => {
    setDetails((prev) => [
      ...prev,
      {
        productId: '',
        quantity: 0,
        price: 0,
      },
    ]);
  };
