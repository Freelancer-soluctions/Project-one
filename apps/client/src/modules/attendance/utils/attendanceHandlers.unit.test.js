import { describe, expect, it, vi } from 'vitest';

import {
  makeDialogHandlers,
  makeFilterHandlers,
  makeSaveHandler,
} from './attendanceHandlers';

const t = (key) => key;

describe('makeFilterHandlers', () => {
  it('resetea la página a 0 y actualiza los filtros al aplicarlos', () => {
    const setPagination = vi.fn();
    const setFilters = vi.fn();
    const { handleSubmitFilters } = makeFilterHandlers({
      setPagination,
      setFilters,
    });

    handleSubmitFilters({ employeeId: 3 });

    const updater = setPagination.mock.calls[0][0];
    expect(updater({ pageIndex: 4, pageSize: 20 })).toEqual({
      pageIndex: 0,
      pageSize: 20,
    });
    expect(setFilters).toHaveBeenCalledWith({ employeeId: 3 });
  });
});

describe('makeDialogHandlers', () => {
  it('handleAddDialog fija el título de alta y abre el diálogo', () => {
    const setOpenDialog = vi.fn();
    const setActionDialog = vi.fn();
    const setSelectedRow = vi.fn();
    const { handleAddDialog } = makeDialogHandlers({
      t,
      setOpenDialog,
      setActionDialog,
      setSelectedRow,
    });

    handleAddDialog();

    expect(setActionDialog).toHaveBeenCalledWith('add_attendance');
    expect(setOpenDialog).toHaveBeenCalledWith(true);
  });
});

describe('makeSaveHandler', () => {
  it('sin id crea el registro y muestra la alerta de éxito de alta', async () => {
    const createAttendance = vi.fn(() => ({ unwrap: async () => ({}) }));
    const updateAttendanceById = vi.fn();
    const setAlertProps = vi.fn();
    const setOpenAlertDialog = vi.fn();
    const setOpenDialog = vi.fn();
    const save = makeSaveHandler({
      t,
      updateAttendanceById,
      createAttendance,
      setAlertProps,
      setOpenAlertDialog,
      setOpenDialog,
    });

    await save({ employeeId: 1 });

    expect(createAttendance).toHaveBeenCalledWith({ employeeId: 1 });
    expect(updateAttendanceById).not.toHaveBeenCalled();
    expect(setAlertProps.mock.calls[0][0]).toMatchObject({
      alertTitle: 'add_record',
      alertMessage: 'added_successfully',
      success: true,
    });
    expect(setOpenAlertDialog).toHaveBeenCalledWith(true);
  });

  it('con id actualiza solo con id y body (PATCH)', async () => {
    const updateAttendanceById = vi.fn(() => ({ unwrap: async () => ({}) }));
    const save = makeSaveHandler({
      t,
      updateAttendanceById,
      createAttendance: vi.fn(),
      setAlertProps: vi.fn(),
      setOpenAlertDialog: vi.fn(),
      setOpenDialog: vi.fn(),
    });

    await save({ id: 7, body: { hours: 8 } });

    expect(updateAttendanceById).toHaveBeenCalledWith({
      id: 7,
      data: { hours: 8 },
    });
  });
});
