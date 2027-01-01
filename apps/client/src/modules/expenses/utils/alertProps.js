/** Success alert props for the create/update flow. */
export const buildSuccessAlertProps = ({ t, isEdit, setOpenDialog }) => ({
  alertTitle: t(isEdit ? 'update_record' : 'add_record'),
  alertMessage: t(isEdit ? 'updated_successfully' : 'added_successfully'),
  cancel: false,
  success: true,
  onSuccess: () => {
    setOpenDialog(false);
  },
  variantSuccess: 'info',
});

/** Error alert props for the create/update flow. */
export const buildErrorAlertProps = ({ t, err }) => ({
  alertTitle: t('error_occurred_message'),
  alertMessage:
    err.data?.message || err.message || t('operation_failed_message'),
  cancel: false,
  success: true, // To show only one button "OK"
  onSuccess: () => {
    /* stay on dialog or close if needed */
  },
  variantSuccess: 'destructive', // Show error styling
});

/** Confirmation alert props before deleting a record. */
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

/** Success alert props after a record is deleted. */
export const buildDeletedAlertProps = ({ t, setOpenDialog }) => ({
  alertTitle: '',
  alertMessage: t('deleted_successfully'),
  cancel: false,
  success: true,
  onSuccess: () => {
    setOpenDialog(false); // Close main dialog if delete was from there
  },
  variantSuccess: 'info',
});

/** Error alert props for the delete flow. */
export const buildDeleteErrorAlertProps = ({ t, err }) => ({
  alertTitle: t('error_occurred_message'),
  alertMessage: err.data?.message || err.message || t('delete_failed_message'),
  cancel: false,
  success: true,
  onSuccess: () => {},
  variantSuccess: 'destructive',
});
