/** Success alert props for the create/update flow. */
export const buildSaveAlertProps = ({ t, isEdit, success, setOpenDialog }) => ({
  alertTitle: t(isEdit ? 'update_record' : 'add_record'),
  alertMessage: t(isEdit ? 'updated_successfully' : 'added_successfully'),
  cancel: false,
  success,
  onSuccess: () => {
    setOpenDialog(false);
  },
  variantSuccess: success ? 'info' : 'destructive',
});

/** Error alert props for the create/update flow. */
export const buildErrorAlertProps = ({ t, setOpenDialog }) => ({
  alertTitle: t('error'),
  alertMessage: t('something_went_wrong'),
  cancel: false,
  success: false,
  onSuccess: () => {
    setOpenDialog(false);
  },
  variantSuccess: 'destructive',
});

/** Confirmation alert props before deleting a news item. */
export const buildConfirmDeleteAlertProps = ({ t, onDelete }) => ({
  alertTitle: t('delete_record'),
  alertMessage: t('request_delete_record'),
  cancel: true,
  success: false,
  destructive: true,
  variantSuccess: '',
  variantDestructive: 'destructive',
  onSuccess: () => {},
  onDelete,
});

/** Success alert props after a news item is deleted. */
export const buildDeletedAlertProps = ({ t, setOpenDialog }) => ({
  alertTitle: '',
  alertMessage: t('deleted_successfully'),
  cancel: false,
  success: true,
  onSuccess: () => {
    setOpenDialog(false);
  },
  variantSuccess: 'info',
});
