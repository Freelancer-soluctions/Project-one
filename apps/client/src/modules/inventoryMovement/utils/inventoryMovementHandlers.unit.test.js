import { describe, expect, it, vi } from 'vitest';

import {
  makeDeleteHandler,
  makeDialogHandlers,
  makeFilterHandlers,
  makeSaveHandler,
} from './inventoryMovementHandlers';

const t = (key) => key;
const okMutation = () => vi.fn(() => ({ unwrap: async () => ({}) }));

describe('makeFilterHandlers', () => {
  it('resetea la página a 0 y actualiza los filtros', () => {
    const setPagination = vi.fn();
    const setFilters = vi.fn();
    makeFilterHandlers({ setPagination, setFilters }).handleSubmitFilters({
      productId: 2,
    });

    const updater = setPagination.mock.calls[0][0];
    expect(updater({ pageIndex: 1, pageSize: 20 })).toEqual({
      pageIndex: 0,
      pageSize: 20,
    });
    expect(setFilters).toHaveBeenCalledWith({ productId: 2 });
  });
});

describe('makeDialogHandlers', () => {
  it('handleEditDialog fija el título de edición y selecciona la fila', () => {
    const setActionDialog = vi.fn();
    const setSelectedRow = vi.fn();
    const setOpenDialog = vi.fn();
    makeDialogHandlers({
      t,
      setOpenDialog,
      setActionDialog,
      setSelectedRow,
    }).handleEditDialog({ id: 5 });

    expect(setActionDialog).toHaveBeenCalledWith('edit_inventory_movement');
    expect(setOpenDialog).toHaveBeenCalledWith(true);
    expect(setSelectedRow).toHaveBeenCalledWith({ id: 5 });
  });
});

describe('makeSaveHandler', () => {
  it('sin id crea el movimiento y muestra la alerta de alta', async () => {
    const createInventoryMovement = okMutation();
    const setAlertProps = vi.fn();
    const save = makeSaveHandler({
      t,
      updateInventoryMovementById: vi.fn(),
      createInventoryMovement,
      setAlertProps,
      setOpenAlertDialog: vi.fn(),
      setOpenDialog: vi.fn(),
    });

    await save({ quantity: 3 });

    expect(createInventoryMovement).toHaveBeenCalledWith({ quantity: 3 });
    expect(setAlertProps.mock.calls[0][0]).toMatchObject({
      alertTitle: 'add_record',
      success: true,
    });
  });
});

describe('makeDeleteHandler', () => {
  it('al confirmar borra el movimiento y muestra la alerta de borrado', async () => {
    const deleteInventoryMovementById = okMutation();
    const setAlertProps = vi.fn();
    const remove = makeDeleteHandler({
      t,
      deleteInventoryMovementById,
      setAlertProps,
      setOpenAlertDialog: vi.fn(),
      setOpenDialog: vi.fn(),
    });

    await remove(7);

    const confirm = setAlertProps.mock.calls[0][0];
    expect(confirm).toMatchObject({
      alertTitle: 'delete_record',
      cancel: true,
    });

    await confirm.onDelete();

    expect(deleteInventoryMovementById).toHaveBeenCalledWith(7);
    expect(setAlertProps.mock.calls[1][0]).toMatchObject({
      alertMessage: 'deleted_successfully',
      success: true,
    });
  });
});
