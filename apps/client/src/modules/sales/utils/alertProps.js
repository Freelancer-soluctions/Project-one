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

const buildStatusUpdatedAlertProps = ({
  t,
  titleKey,
  messageKey,
  setOpenDialog,
}) => ({
  alertTitle: t(titleKey),
  alertMessage: t(messageKey),
  cancel: false,
  success: true,
  onSuccess: () => {
    setOpenDialog(false);
  },
  variantSuccess: 'info',
});

/** Generic failure alert (destructive styling). */
export const buildErrorAlertProps = (t) => ({
  alertTitle: t('operation_failed'),
  alertMessage: t('operation_failed_message'),
  cancel: false,
  success: true,
  onSuccess: () => {},
  variantSuccess: 'destructive',
});

/** Confirmation for transitions that reverse stock (cancel/refund). */
export const buildReversalConfirmAlertProps = ({
  t,
  nextStatus,
  onConfirm,
}) => {
  const isCancel = nextStatus === 'CANCELLED';
  return {
    alertTitle: t(isCancel ? 'cancel_sale' : 'refund_sale'),
    alertMessage: t(isCancel ? 'confirm_cancel_sale' : 'confirm_refund_sale'),
    confirmLabel: t(isCancel ? 'cancel_sale' : 'status_action_refunded'),
    cancel: true,
    success: false,
    destructive: true,
    variantSuccess: '',
    variantDestructive: 'destructive',
    onSuccess: () => {},
    onDelete: onConfirm,
  };
};

/** Shows a status/payment success alert. */
export const makeStatusAlertHandler =
  ({ t, setAlertProps, setOpenAlertDialog, setOpenDialog }) =>
  (titleKey, messageKey) => {
    setAlertProps(
      buildStatusUpdatedAlertProps({
        t,
        titleKey,
        messageKey,
        setOpenDialog,
      })
    );
    setOpenAlertDialog(true);
  };
