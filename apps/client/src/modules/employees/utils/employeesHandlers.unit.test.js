import { describe, expect, it, vi } from 'vitest';

import {
  makeDeleteHandler,
  makeDialogHandlers,
  makeFilterHandlers,
  makeSaveHandler,
} from './employeesHandlers';

const t = (key) => key;

describe('makeFilterHandlers', () => {
  it('resetea la página a 0 y actualiza los filtros al aplicarlos', () => {
    const setPagination = vi.fn();
    const setFilters = vi.fn();
    const { handleSubmitFilters } = makeFilterHandlers({
      setPagination,
      setFilters,
    });

    handleSubmitFilters({ department: 'IT' });

    const updater = setPagination.mock.calls[0][0];
    expect(updater({ pageIndex: 5, pageSize: 20 })).toEqual({
      pageIndex: 0,
      pageSize: 20,
    });
    expect(setFilters).toHaveBeenCalledWith({ department: 'IT' });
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

    handleEditDialog({ id: 2 });

    expect(setActionDialog).toHaveBeenCalledWith('edit_employee');
    expect(setOpenDialog).toHaveBeenCalledWith(true);
    expect(setSelectedRow).toHaveBeenCalledWith({ id: 2 });
  });
});

describe('makeSaveHandler', () => {
  it('sin id crea el empleado y muestra la alerta de alta', async () => {
    const createEmployee = vi.fn(() => ({ unwrap: async () => ({}) }));
    const setAlertProps = vi.fn();
    const save = makeSaveHandler({
      t,
      updateEmployeeById: vi.fn(),
      createEmployee,
      setAlertProps,
      setOpenAlertDialog: vi.fn(),
      setOpenDialog: vi.fn(),
    });

    await save({ firstName: 'Ana' });

    expect(createEmployee).toHaveBeenCalledWith({ firstName: 'Ana' });
    expect(setAlertProps.mock.calls[0][0]).toMatchObject({
      alertTitle: 'add_record',
      success: true,
    });
  });
});

describe('makeDeleteHandler', () => {
  it('al confirmar borra el empleado y muestra la alerta de borrado', async () => {
    const deleteEmployeeById = vi.fn(() => ({ unwrap: async () => ({}) }));
    const setAlertProps = vi.fn();
    const remove = makeDeleteHandler({
      t,
      deleteEmployeeById,
      setAlertProps,
      setOpenAlertDialog: vi.fn(),
      setOpenDialog: vi.fn(),
    });

    await remove(6);

    const confirm = setAlertProps.mock.calls[0][0];
    expect(confirm).toMatchObject({
      alertTitle: 'delete_record',
      cancel: true,
    });

    await confirm.onDelete();

    expect(deleteEmployeeById).toHaveBeenCalledWith(6);
    expect(setAlertProps.mock.calls[1][0]).toMatchObject({
      alertMessage: 'deleted_successfully',
      success: true,
    });
  });
});
