import { describe, expect, it, vi } from 'vitest';

import {
  makeDeleteHandler,
  makeDialogHandlers,
  makeFilterHandlers,
  makeSaveHandler,
} from './clientsHandlers';

const t = (key) => key;

describe('makeFilterHandlers', () => {
  it('resetea la página a 0 y actualiza los filtros al aplicarlos', () => {
    const setPagination = vi.fn();
    const setFilters = vi.fn();
    const { handleSubmitFilters } = makeFilterHandlers({
      setPagination,
      setFilters,
    });

    handleSubmitFilters({ name: 'acme' });

    const updater = setPagination.mock.calls[0][0];
    expect(updater({ pageIndex: 2, pageSize: 20 })).toEqual({
      pageIndex: 0,
      pageSize: 20,
    });
    expect(setFilters).toHaveBeenCalledWith({ name: 'acme' });
  });
});

describe('makeDialogHandlers', () => {
  it('handleAddDialog fija el título de alta y abre el diálogo', () => {
    const setOpenDialog = vi.fn();
    const setActionDialog = vi.fn();
    const { handleAddDialog } = makeDialogHandlers({
      t,
      setOpenDialog,
      setActionDialog,
      setSelectedRow: vi.fn(),
    });

    handleAddDialog();

    expect(setActionDialog).toHaveBeenCalledWith('add_client');
    expect(setOpenDialog).toHaveBeenCalledWith(true);
  });
});

describe('makeSaveHandler', () => {
  it('con id actualiza con id y body (PATCH) y muestra alerta de edición', async () => {
    const updateClientById = vi.fn(() => ({ unwrap: async () => ({}) }));
    const setAlertProps = vi.fn();
    const save = makeSaveHandler({
      t,
      updateClientById,
      createClient: vi.fn(),
      setAlertProps,
      setOpenAlertDialog: vi.fn(),
      setOpenDialog: vi.fn(),
    });

    await save({ id: 5, body: { phone: '600' } });

    expect(updateClientById).toHaveBeenCalledWith({
      id: 5,
      data: { phone: '600' },
    });
    expect(setAlertProps.mock.calls[0][0]).toMatchObject({
      alertTitle: 'update_record',
      success: true,
    });
  });
});

describe('makeDeleteHandler', () => {
  it('al confirmar borra el cliente y muestra la alerta de borrado', async () => {
    const deleteClientById = vi.fn(() => ({ unwrap: async () => ({}) }));
    const setAlertProps = vi.fn();
    const setOpenAlertDialog = vi.fn();
    const remove = makeDeleteHandler({
      t,
      deleteClientById,
      setAlertProps,
      setOpenAlertDialog,
      setOpenDialog: vi.fn(),
    });

    await remove(8);

    const confirm = setAlertProps.mock.calls[0][0];
    expect(confirm).toMatchObject({
      alertTitle: 'delete_record',
      cancel: true,
    });

    await confirm.onDelete();

    expect(deleteClientById).toHaveBeenCalledWith(8);
    expect(setAlertProps.mock.calls[1][0]).toMatchObject({
      alertMessage: 'deleted_successfully',
      success: true,
    });
  });
});
