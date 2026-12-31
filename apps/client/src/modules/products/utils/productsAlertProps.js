/** Success alert props for the create/update flow (navigates on OK). */
export const buildSuccessAlertProps = ({ t, isEdit, navigate }) => ({
  alertTitle: t(isEdit ? 'update_record' : 'add_record'),
  alertMessage: t(isEdit ? 'updated_successfully' : 'added_successfully'),
  cancel: false,
  success: true,
  onSuccess: () => {
    navigate('/home/products');
  },
  variantSuccess: 'info',
});

/** Success alert props after a record is deleted. */
export const buildDeletedAlertProps = ({ t, navigate }) => ({
  alertTitle: '',
  alertMessage: t('deleted_successfully'),
  cancel: false,
  success: true,
  onSuccess: () => {
    navigate('/home/products');
  },
  variantSuccess: 'info',
});

/** Success alert props after attributes are saved. */
export const buildSavedAlertProps = ({ t, navigate }) => ({
  alertTitle: t('save_record'),
  alertMessage: t('saved_successfully'),
  cancel: false,
  success: true,
  onSuccess: () => {
    navigate('/home/products');
  },
  variantSuccess: 'info',
});

/** Delete-confirmation alert props. */
export const buildDeleteConfirmAlertProps = ({ t, onDelete }) => ({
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
