import { describe, expect, it, vi } from 'vitest';

import { makeSaveHandler, runDeleteFlow } from './eventsHandlers';

const t = (key) => key;

const okMutation = () => vi.fn(() => ({ unwrap: async () => ({}) }));
const failMutation = () =>
  vi.fn(() => ({ unwrap: async () => Promise.reject(new Error('boom')) }));

describe('makeSaveHandler', () => {
  it('sin id crea el evento, muestra alerta de alta y cierra el diálogo', async () => {
    const createMutation = okMutation();
    const setAlertProps = vi.fn();
    const setOpenAlertDialog = vi.fn();
    const setIsDialogOpen = vi.fn();
    const onSubmit = makeSaveHandler({
      createMutation,
      updateMutation: vi.fn(),
      t,
      setAlertProps,
      setOpenAlertDialog,
      setIsDialogOpen,
    });

    await onSubmit({ title: 'Charla' });

    expect(createMutation).toHaveBeenCalledWith({ title: 'Charla' });
    expect(setAlertProps).toHaveBeenCalledWith(
      expect.objectContaining({
        alertTitle: 'add_record',
        alertMessage: 'added_successfully',
        success: true,
      })
    );
    expect(setOpenAlertDialog).toHaveBeenCalledWith(true);
    expect(setIsDialogOpen).toHaveBeenCalledWith(false);
  });

  it('con id actualiza con id y data (PATCH)', async () => {
    const updateMutation = okMutation();
    const setAlertProps = vi.fn();
    const onSubmit = makeSaveHandler({
      createMutation: vi.fn(),
      updateMutation,
      t,
      setAlertProps,
      setOpenAlertDialog: vi.fn(),
      setIsDialogOpen: vi.fn(),
    });

    await onSubmit({ id: 3, body: { title: 'Nueva' } });

    expect(updateMutation).toHaveBeenCalledWith({
      id: 3,
      data: { title: 'Nueva' },
    });
    expect(setAlertProps.mock.calls[0][0]).toMatchObject({
      alertTitle: 'update_record',
      success: true,
    });
  });

  it('en error muestra alerta de error y mantiene el diálogo abierto', async () => {
    const setAlertProps = vi.fn();
    const setIsDialogOpen = vi.fn();
    const onSubmit = makeSaveHandler({
      createMutation: failMutation(),
      updateMutation: vi.fn(),
      t,
      setAlertProps,
      setOpenAlertDialog: vi.fn(),
      setIsDialogOpen,
    });

    await onSubmit({ title: 'x' });

    expect(setAlertProps.mock.calls[0][0]).toMatchObject({
      alertTitle: 'error',
      alertMessage: 'something_went_wrong',
      success: false,
      variantSuccess: 'destructive',
    });
    expect(setIsDialogOpen).not.toHaveBeenCalled();
  });
});

describe('runDeleteFlow', () => {
  it('tras borrar muestra la alerta de éxito', async () => {
    const deleteMutation = okMutation();
    const setAlertProps = vi.fn();
    const setOpenAlertDialog = vi.fn();

    await runDeleteFlow({
      deleteMutation,
      id: 12,
      t,
      setAlertProps,
      setOpenAlertDialog,
    });

    expect(deleteMutation).toHaveBeenCalledWith(12);
    expect(setAlertProps).toHaveBeenCalledWith(
      expect.objectContaining({
        alertMessage: 'deleted_successfully',
        success: true,
      })
    );
    expect(setOpenAlertDialog).toHaveBeenCalledWith(true);
  });

  it('si falla el borrado no abre el alert de resultado', async () => {
    const setAlertProps = vi.fn();
    const setOpenAlertDialog = vi.fn();
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    await runDeleteFlow({
      deleteMutation: failMutation(),
      id: 1,
      t,
      setAlertProps,
      setOpenAlertDialog,
    });

    expect(setAlertProps).not.toHaveBeenCalled();
    expect(setOpenAlertDialog).not.toHaveBeenCalled();
    consoleSpy.mockRestore();
  });
});
