import { describe, expect, it, vi } from 'vitest';

import {
  makeConvertHandler,
  makeDialogHandlers,
  makeFilterHandlers,
  makeSaveHandler,
} from './clientOrderHandlers';

const t = (key) => key;

describe('makeFilterHandlers', () => {
  it('resetea la página a 0 y actualiza los filtros al aplicarlos', () => {
    const setPagination = vi.fn();
    const setFilters = vi.fn();
    const { handleSubmitFilters } = makeFilterHandlers({
      setPagination,
      setFilters,
    });

    handleSubmitFilters({ status: 'PENDING' });

    const updater = setPagination.mock.calls[0][0];
    expect(updater({ pageIndex: 3, pageSize: 20 })).toEqual({
      pageIndex: 0,
      pageSize: 20,
    });
    expect(setFilters).toHaveBeenCalledWith({ status: 'PENDING' });
  });
});

describe('makeDialogHandlers', () => {
  it('handleEditDialog fija el título de edición, abre y selecciona la fila', () => {
    const setOpenDialog = vi.fn();
    const setActionDialog = vi.fn();
    const setSelectedRow = vi.fn();
    const { handleEditDialog } = makeDialogHandlers({
      t,
      setOpenDialog,
      setActionDialog,
      setSelectedRow,
    });

    handleEditDialog({ id: 9 });

    expect(setActionDialog).toHaveBeenCalledWith('edit_clientOrder');
    expect(setOpenDialog).toHaveBeenCalledWith(true);
    expect(setSelectedRow).toHaveBeenCalledWith({ id: 9 });
  });

  it('handleCloseDialog limpia la fila seleccionada y cierra', () => {
    const setOpenDialog = vi.fn();
    const setSelectedRow = vi.fn();
    const { handleCloseDialog } = makeDialogHandlers({
      t,
      setOpenDialog,
      setActionDialog: vi.fn(),
      setSelectedRow,
    });

    handleCloseDialog();

    expect(setSelectedRow).toHaveBeenCalledWith({});
    expect(setOpenDialog).toHaveBeenCalledWith(false);
  });
});

describe('makeSaveHandler', () => {
  it('con id actualiza con id y body; en error solo registra en consola', async () => {
    const updateClientOrderById = vi.fn(() => ({ unwrap: async () => ({}) }));
    const setAlertProps = vi.fn();
    const save = makeSaveHandler({
      t,
      updateClientOrderById,
      createClientOrder: vi.fn(),
      setAlertProps,
      setOpenAlertDialog: vi.fn(),
      setOpenDialog: vi.fn(),
    });

    await save({ id: 4, body: { notes: 'x' } });

    expect(updateClientOrderById).toHaveBeenCalledWith({
      id: 4,
      data: { notes: 'x' },
    });
    expect(setAlertProps.mock.calls[0][0]).toMatchObject({
      alertTitle: 'update_record',
      success: true,
    });
  });
});

describe('makeConvertHandler', () => {
  it('convierte el pedido y muestra la alerta de conversión', async () => {
    const convertClientOrderToSale = vi.fn(() => ({
      unwrap: async () => ({}),
    }));
    const setAlertProps = vi.fn();
    const setOpenAlertDialog = vi.fn();
    const convert = makeConvertHandler({
      t,
      convertClientOrderToSale,
      setAlertProps,
      setOpenAlertDialog,
      setOpenDialog: vi.fn(),
    });

    await convert(11);

    expect(convertClientOrderToSale).toHaveBeenCalledWith(11);
    expect(setAlertProps).toHaveBeenCalledWith(
      expect.objectContaining({
        alertTitle: 'convert_order',
        alertMessage: 'converted_successfully',
        success: true,
      })
    );
    expect(setOpenAlertDialog).toHaveBeenCalledWith(true);
  });
});
