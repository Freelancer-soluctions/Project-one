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
export const buildErrorAlertProps = ({ t }) => ({
  alertTitle: t('error'),
  alertMessage: t('operation_failed'),
  cancel: false,
  success: false,
  destructive: true,
  variantDestructive: 'destructive',
});

/** Success alert props after a record is deleted. */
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

/** Error alert props for the delete flow. */
export const buildDeleteErrorAlertProps = ({ t }) => ({
  alertTitle: t('error'),
  alertMessage: t('delete_failed'),
  cancel: false,
  success: false,
  destructive: true,
  variantDestructive: 'destructive',
});
