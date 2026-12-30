import { buildDeletedAlertProps, buildSaveAlertProps } from './alertProps';

/**
 * Muestra el AlertDialog de resultado tras borrar un evento.
 *
 * @param {Object} p - Dependencias del flujo.
 * @param {Object} p.deleteMutation - Mutación RTK de borrado.
 * @param {number} p.id - Id del evento.
 * @param {Function} p.t - Traductor.
 * @param {Function} p.setAlertProps - Setter de props del alert.
 * @param {Function} p.setOpenAlertDialog - Setter de apertura del alert.
 */
export const runDeleteFlow = async ({
  deleteMutation,
  id,
  t,
  setAlertProps,
  setOpenAlertDialog,
}) => {
  try {
    await deleteMutation(id).unwrap();
    setAlertProps(buildDeletedAlertProps(t));
    setOpenAlertDialog(true);
  } catch (err) {
    console.error('Error deleting:', err);
  }
};

/**
 * Envía el form de eventos (crea o actualiza según venga id) y muestra el
 * resultado en el AlertDialog. Devuelve el handler listo para el dialog.
 *
 * @param {Object} p - Dependencias del flujo.
 * @param {Object} p.createMutation - Mutación RTK de creación.
 * @param {Object} p.updateMutation - Mutación RTK de actualización.
 * @param {Function} p.t - Traductor.
 * @param {Function} p.setAlertProps - Setter de props del alert.
 * @param {Function} p.setOpenAlertDialog - Setter de apertura del alert.
 * @param {Function} p.setIsDialogOpen - Setter de apertura del dialog.
 * @returns {Function} onSubmit(result).
 */
export const makeSaveHandler = ({
  createMutation,
  updateMutation,
  t,
  setAlertProps,
  setOpenAlertDialog,
  setIsDialogOpen,
}) =>
  async function onSubmit(result) {
    try {
      if (result?.id) {
        await updateMutation({ id: result.id, data: result.body }).unwrap();
      } else {
        await createMutation(result).unwrap();
      }

      setAlertProps(buildSaveAlertProps(t, result?.id, true));
      setOpenAlertDialog(true);
      setIsDialogOpen(false);
    } catch {
      setAlertProps(buildSaveAlertProps(t, result?.id, false));
      setOpenAlertDialog(true);
    }
  };
