import { describe, it, expect, vi } from 'vitest';

import {
  makeDeleteHandler,
  makeDialogHandlers,
  makeFilterHandlers,
  makeSaveHandler,
} from './payrollHandlers';

const t = (key) => key;
const unwrapOk = (value) => ({ unwrap: () => Promise.resolve(value) });

describe('payroll handlers', () => {
  it('makeFilterHandlers resetea pageIndex a 0 y aplica los filtros', () => {
    const setPagination = vi.fn();
    const setFilters = vi.fn();
    const handlers = makeFilterHandlers({ setPagination, setFilters });

    handlers.handleSubmitFilters({ q: 'x' });

    expect(
      setPagination.mock.calls[0][0]({ pageIndex: 2, pageSize: 20 })
    ).toEqual({ pageIndex: 0, pageSize: 20 });
    expect(setFilters).toHaveBeenCalledWith({ q: 'x' });
  });

  it('makeDialogHandlers abre alta, edición y cierra', () => {
    const setOpenDialog = vi.fn();
    const setActionDialog = vi.fn();
    const setSelectedRow = vi.fn();
    const handlers = makeDialogHandlers({
      t,
      setOpenDialog,
      setActionDialog,
      setSelectedRow,
    });

    handlers.handleAddDialog();
    expect(setActionDialog).toHaveBeenCalledWith('add_payroll');
    handlers.handleEditDialog({ id: 1 });
    expect(setSelectedRow).toHaveBeenCalledWith({ id: 1 });
    handlers.handleCloseDialog();
    expect(setSelectedRow).toHaveBeenLastCalledWith({});
  });

  it('makeSaveHandler crea y muestra alerta de alta', async () => {
    const createPayroll = vi.fn(() => unwrapOk({}));
    const setAlertProps = vi.fn();
    const setOpenAlertDialog = vi.fn();
    const handler = makeSaveHandler({
      t,
      updatePayrollById: vi.fn(),
      createPayroll,
      setAlertProps,
      setOpenAlertDialog,
      setOpenDialog: vi.fn(),
    });

    await handler({ amount: 10 });

    expect(createPayroll).toHaveBeenCalledWith({ amount: 10 });
    expect(setOpenAlertDialog).toHaveBeenCalledWith(true);
  });

  it('makeDeleteHandler confirma, borra y muestra alerta', async () => {
    const deletePayrollById = vi.fn(() => unwrapOk({}));
    const setAlertProps = vi.fn();
    const setOpenAlertDialog = vi.fn();
    const handler = makeDeleteHandler({
      t,
      deletePayrollById,
      setAlertProps,
      setOpenAlertDialog,
      setOpenDialog: vi.fn(),
    });

    await handler(4);
    await setAlertProps.mock.calls[0][0].onDelete();

    expect(deletePayrollById).toHaveBeenCalledWith(4);
    expect(setAlertProps).toHaveBeenLastCalledWith(
      expect.objectContaining({ alertMessage: 'deleted_successfully' })
    );
  });
});
