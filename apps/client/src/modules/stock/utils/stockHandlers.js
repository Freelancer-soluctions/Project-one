import {
  buildConfirmDeleteAlertProps,
  buildDeletedAlertProps,
  buildSuccessAlertProps,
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

/** Create payload: strings back to numbers for the API. */
export const toCreateStockPayload = (result) => ({
  quantity: Number(result.quantity),
  minimum: Number(result.minimum),
  maximum: result.maximum ? Number(result.maximum) : null,
  lot: result.lot,
  unitMeasure: result.unitMeasure,
  expirationDate: result.expirationDate,
  productId: Number(result.productId),
  warehouseId: Number(result.warehouseId),
  unitCost:
    result.unitCost === '' || result.unitCost == null
      ? null
      : Number(result.unitCost),
});

/** Save handler: create or update, then show the success alert. */
export const makeSaveHandler =
  ({
    t,
    updateStockById,
    createStock,
    setAlertProps,
    setOpenAlertDialog,
    setOpenDialog,
  }) =>
  async (result) => {
    try {
      if (result?.id) {
        await updateStockById({ id: result.id, data: result.body }).unwrap();
      } else {
        await createStock(toCreateStockPayload(result)).unwrap();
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
    setActionDialog(t('add_stock'));
    setOpenDialog(true);
    setSelectedRow({});
  },
  handleEditDialog: (row) => {
    setActionDialog(t('edit_stock'));
    setOpenDialog(true);
    setSelectedRow(row);
  },
  handleCloseDialog: () => {
    setSelectedRow({});
    setOpenDialog(false);
  },
});

/** Delete-confirmation handler for a stock record. */
export const makeDeleteHandler =
  ({ t, deleteStockById, setAlertProps, setOpenAlertDialog, setOpenDialog }) =>
  async (id) => {
    try {
      setAlertProps(
        buildConfirmDeleteAlertProps({
          t,
          onDelete: async () => {
            try {
              await deleteStockById(id).unwrap();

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
