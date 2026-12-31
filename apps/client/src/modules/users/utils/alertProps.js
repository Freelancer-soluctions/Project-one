/** Success alert props for the update flow (navigates back on OK). */
export const buildUpdatedAlertProps = ({ t, navigate }) => ({
  alertTitle: t('update_record'),
  alertMessage: t('updated_successfully'),
  cancel: false,
  success: true,
  onSuccess: () => {
    navigate('/home/users');
  },
  variantSuccess: 'info',
});

/** Success alert props after a record is deleted. */
export const buildDeletedAlertProps = ({ t }) => ({
  alertTitle: '',
  alertMessage: t('deleted_successfully'),
  cancel: false,
  success: true,
  onSuccess: () => {},
  variantSuccess: 'info',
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
