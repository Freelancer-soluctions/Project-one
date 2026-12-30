import { describe, expect, it, vi } from 'vitest';

import { makeDialogHandlers, makeFilterHandlers } from './vacationHandlers';

describe('makeFilterHandlers', () => {
  it('resetea pageIndex a 0 conservando pageSize y aplica los filtros', () => {
    const setPagination = vi.fn();
    const setFilters = vi.fn();
    const { handleSubmitFilters } = makeFilterHandlers({
      setPagination,
      setFilters,
    });

    handleSubmitFilters({ status: 'APPROVED' });

    const updater = setPagination.mock.calls[0][0];
    expect(updater({ pageIndex: 3, pageSize: 20 })).toEqual({
      pageIndex: 0,
      pageSize: 20,
    });
    expect(setFilters).toHaveBeenCalledWith({ status: 'APPROVED' });
  });
});

describe('makeDialogHandlers', () => {
  const t = (key) => `t:${key}`;

  it('handleAddDialog abre el diálogo en modo alta', () => {
    const setActionDialog = vi.fn();
    const setOpenDialog = vi.fn();
    const handlers = makeDialogHandlers({
      t,
      setOpenDialog,
      setActionDialog,
      setSelectedRow: vi.fn(),
    });

    handlers.handleAddDialog();

    expect(setActionDialog).toHaveBeenCalledWith('t:add_vacation');
    expect(setOpenDialog).toHaveBeenCalledWith(true);
  });

  it('handleEditDialog abre el diálogo en modo edición con la fila', () => {
    const setSelectedRow = vi.fn();
    const handlers = makeDialogHandlers({
      t,
      setOpenDialog: vi.fn(),
      setActionDialog: vi.fn(),
      setSelectedRow,
    });
    const row = { id: 7 };

    handlers.handleEditDialog(row);

    expect(setSelectedRow).toHaveBeenCalledWith(row);
  });

  it('handleCloseDialog limpia la fila seleccionada y cierra', () => {
    const setSelectedRow = vi.fn();
    const setOpenDialog = vi.fn();
    const handlers = makeDialogHandlers({
      t,
      setOpenDialog,
      setActionDialog: vi.fn(),
      setSelectedRow,
    });

    handlers.handleCloseDialog();

    expect(setSelectedRow).toHaveBeenCalledWith({});
    expect(setOpenDialog).toHaveBeenCalledWith(false);
  });
});
