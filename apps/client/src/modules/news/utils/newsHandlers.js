import {
  buildConfirmDeleteAlertProps,
  buildDeletedAlertProps,
  buildErrorAlertProps,
  buildSaveAlertProps,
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

/** Save handler: create or update, then show success/error alert. */
export const makeSaveHandler =
  ({
    t,
    updateNewById,
    createNew,
    setAlertProps,
    setOpenAlertDialog,
    setOpenDialog,
  }) =>
  async (result) => {
    try {
      if (result?.id) {
        await updateNewById({ id: result.id, data: result.body }).unwrap();
      } else {
        await createNew(result).unwrap();
      }

      setAlertProps(
        buildSaveAlertProps({
          t,
          isEdit: !!result?.id,
          success: true,
          setOpenDialog,
        })
      );
      setOpenAlertDialog(true);
    } catch (err) {
      console.error('Error:', err);
      setAlertProps(buildErrorAlertProps({ t, setOpenDialog }));
      setOpenAlertDialog(true);
    }
  };

/** Delete-confirmation handler for a news item. */
export const makeDeleteHandler =
  ({ t, deleteNewById, setAlertProps, setOpenAlertDialog, setOpenDialog }) =>
  async (id) => {
    try {
      setAlertProps(
        buildConfirmDeleteAlertProps({
          t,
          onDelete: async () => {
            try {
              await deleteNewById(id).unwrap();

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
