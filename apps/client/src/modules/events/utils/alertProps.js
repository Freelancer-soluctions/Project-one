/**
 * Construye las props del AlertDialog tras guardar (éxito o error).
 *
 * @param {Function} t - Traductor de i18next.
 * @param {boolean} isUpdate - true si la operación fue edición (no creación).
 * @param {boolean} isSuccess - true si la operación terminó bien.
 * @returns {Object} Props listas para el AlertDialogComponent.
 */
export const buildSaveAlertProps = (t, isUpdate, isSuccess) => ({
  alertTitle: t(
    isSuccess ? (isUpdate ? 'update_record' : 'add_record') : 'error'
  ),
  alertMessage: t(
    isSuccess
      ? isUpdate
        ? 'updated_successfully'
        : 'added_successfully'
      : 'something_went_wrong'
  ),
  cancel: false,
  success: isSuccess,
  onSuccess: () => {},
  variantSuccess: isSuccess ? 'info' : 'destructive',
});

/**
 * Construye las props del AlertDialog de confirmación de borrado.
 *
 * @param {Function} t - Traductor.
 * @param {Function} confirmDelete - Acción de borrado ya preparada.
 * @returns {Object} Props para el AlertDialogComponent.
 */
export const buildDeleteAlertProps = (t, confirmDelete) => ({
  alertTitle: t('delete_record'),
  alertMessage: t('request_delete_record'),
  cancel: true,
  success: false,
  destructive: true,
  variantSuccess: '',
  variantDestructive: 'destructive',
  onSuccess: () => {},
  onDelete: confirmDelete,
});

/**
 * Props del AlertDialog de resultado tras borrar un evento.
 *
 * @param {Function} t - Traductor.
 * @returns {Object} Props para el AlertDialogComponent.
 */
export const buildDeletedAlertProps = (t) => ({
  alertTitle: '',
  alertMessage: t('deleted_successfully'),
  cancel: false,
  success: true,
  onSuccess: () => {},
  variantSuccess: 'info',
});
