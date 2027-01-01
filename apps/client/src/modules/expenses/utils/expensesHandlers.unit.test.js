import { describe, expect, it, vi } from 'vitest';

import {
  makeDeleteHandler,
  makeDialogHandlers,
  makeFilterHandlers,
  makeSaveHandler,
} from './expensesHandlers';

const t = (key) => key;
const okMutation = () => vi.fn(() => ({ unwrap: async () => ({}) }));
const failMutation = (message) =>
  vi.fn(() => ({
    unwrap: async () => {
      throw new Error(message);
    },
  }));

describe('makeFilterHandlers', () => {
  it('resetea la página a 0 y actualiza los filtros', () => {
    const setPagination = vi.fn();
    const setFilters = vi.fn();
    makeFilterHandlers({ setPagination, setFilters }).handleSubmitFilters({
      category: 'travel',
    });

    const updater = setPagination.mock.calls[0][0];
    expect(updater({ pageIndex: 2, pageSize: 20 })).toEqual({
      pageIndex: 0,
      pageSize: 20,
    });
    expect(setFilters).toHaveBeenCalledWith({ category: 'travel' });
  });
});

describe('makeDialogHandlers', () => {
  it('handleAddDialog fija el título de alta y abre', () => {
    const setActionDialog = vi.fn();
    const setOpenDialog = vi.fn();
    makeDialogHandlers({
      t,
      setOpenDialog,
      setActionDialog,
      setSelectedRow: vi.fn(),
    }).handleAddDialog();

    expect(setActionDialog).toHaveBeenCalledWith('add_expense');
    expect(setOpenDialog).toHaveBeenCalledWith(true);
  });
});

describe('makeSaveHandler', () => {
  it('con id actualiza con id y body y muestra alerta de edición', async () => {
    const updateExpenseById = okMutation();
    const setAlertProps = vi.fn();
    const save = makeSaveHandler({
      t,
      updateExpenseById,
      createExpense: vi.fn(),
      setAlertProps,
      setOpenAlertDialog: vi.fn(),
      setOpenDialog: vi.fn(),
    });

    await save({ id: 4, body: { total: 10 } });

    expect(updateExpenseById).toHaveBeenCalledWith({
      id: 4,
      data: { total: 10 },
    });
    expect(setAlertProps.mock.calls[0][0]).toMatchObject({
      alertTitle: 'update_record',
      success: true,
    });
  });

  it('en error muestra la alerta de error con el mensaje del servidor', async () => {
    const setAlertProps = vi.fn();
    const save = makeSaveHandler({
      t,
      updateExpenseById: vi.fn(),
      createExpense: failMutation('Monto inválido'),
      setAlertProps,
      setOpenAlertDialog: vi.fn(),
      setOpenDialog: vi.fn(),
    });

    await save({ description: 'x' });

    expect(setAlertProps.mock.calls[0][0]).toMatchObject({
      alertTitle: 'error_occurred_message',
      alertMessage: 'Monto inválido',
      variantSuccess: 'destructive',
    });
  });
});

describe('makeDeleteHandler', () => {
  it('al confirmar y fallar muestra la alerta de error de borrado', async () => {
    const setAlertProps = vi.fn();
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const remove = makeDeleteHandler({
      t,
      deleteExpenseById: failMutation(undefined),
      setAlertProps,
      setOpenAlertDialog: vi.fn(),
      setOpenDialog: vi.fn(),
    });

    await remove(9);
    await setAlertProps.mock.calls[0][0].onDelete();

    expect(setAlertProps.mock.calls[1][0]).toMatchObject({
      alertTitle: 'error_occurred_message',
      alertMessage: 'delete_failed_message',
      variantSuccess: 'destructive',
    });
    consoleSpy.mockRestore();
  });
});
