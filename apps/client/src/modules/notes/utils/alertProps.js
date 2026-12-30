/** Success alert props for create/edit confirmations. */
export const buildSuccessAlertProps = ({
  t,
  titleKey,
  messageKey,
  setOpenAlertDialog,
}) => ({
  alertTitle: t(titleKey),
  alertMessage: t(messageKey),
  cancel: false,
  success: true,
  onSuccess: () => {
    setOpenAlertDialog(false);
  },
  variantSuccess: 'info',
});

/** Confirmation alert props before deleting a note. */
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

/** Success alert props after a note is deleted. */
export const buildDeletedAlertProps = ({ t, setOpenAlertDialog }) => ({
  alertTitle: '',
  alertMessage: t('deleted_successfully'),
  cancel: false,
  success: true,
  onSuccess: () => {
    setOpenAlertDialog(false);
  },
  variantSuccess: 'info',
});
