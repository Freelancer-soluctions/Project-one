import { describe, it, expect, vi, beforeEach } from 'vitest';

import {
  makeDeleteHandler,
  makeDialogHandlers,
  makeFilterHandlers,
  makeSaveHandler,
} from './warehouseHandlers';

const t = (key) => key;
const unwrapOk = (value) => ({ unwrap: () => Promise.resolve(value) });
const unwrapFail = (error) => ({ unwrap: () => Promise.reject(error) });

describe('warehouse handlers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('makeFilterHandlers', () => {
    it('resetea pageIndex a 0 y aplica los filtros nuevos', () => {
      const setPagination = vi.fn();
      const setFilters = vi.fn();
      const handlers = makeFilterHandlers({ setPagination, setFilters });

      handlers.handleSubmitFilters({ name: 'Main' });

      const updater = setPagination.mock.calls[0][0];
      expect(updater({ pageIndex: 3, pageSize: 20 })).toEqual({
        pageIndex: 0,
        pageSize: 20,
      });
      expect(setFilters).toHaveBeenCalledWith({ name: 'Main' });
    });
  });

  describe('makeDialogHandlers', () => {
    const setup = () => {
      const setOpenDialog = vi.fn();
      const setActionDialog = vi.fn();
      const setSelectedRow = vi.fn();
      const handlers = makeDialogHandlers({
        t,
        setOpenDialog,
        setActionDialog,
        setSelectedRow,
      });
      return { handlers, setOpenDialog, setActionDialog, setSelectedRow };
    };

    it('handleAddDialog abre el diálogo en modo alta', () => {
      const { handlers, setOpenDialog, setActionDialog } = setup();

      handlers.handleAddDialog();

      expect(setActionDialog).toHaveBeenCalledWith('add_warehouse');
      expect(setOpenDialog).toHaveBeenCalledWith(true);
    });

    it('handleEditDialog abre el diálogo en modo edición con la fila', () => {
      const { handlers, setOpenDialog, setActionDialog, setSelectedRow } =
        setup();
      const row = { id: 3 };

      handlers.handleEditDialog(row);

      expect(setActionDialog).toHaveBeenCalledWith('edit_warehouse');
      expect(setSelectedRow).toHaveBeenCalledWith(row);
      expect(setOpenDialog).toHaveBeenCalledWith(true);
    });

    it('handleCloseDialog limpia la fila seleccionada y cierra', () => {
      const { handlers, setOpenDialog, setSelectedRow } = setup();

      handlers.handleCloseDialog();

      expect(setSelectedRow).toHaveBeenCalledWith({});
      expect(setOpenDialog).toHaveBeenCalledWith(false);
    });
  });

  describe('makeSaveHandler', () => {
    const setup = (overrides = {}) => {
      const deps = {
        t,
        updateWarehouseById: vi.fn(() => unwrapOk({})),
        createWarehouse: vi.fn(() => unwrapOk({})),
        setAlertProps: vi.fn(),
        setOpenAlertDialog: vi.fn(),
        setOpenDialog: vi.fn(),
        ...overrides,
      };
      return { deps, save: makeSaveHandler(deps) };
    };

    it('crea con el resultado del formulario y muestra alerta de alta', async () => {
      const { deps, save } = setup();
      const form = { name: 'Main', address: 'Av. 1' };

      await save(form);

      expect(deps.createWarehouse).toHaveBeenCalledWith(form);
      expect(deps.updateWarehouseById).not.toHaveBeenCalled();
      expect(deps.setAlertProps).toHaveBeenCalledWith(
        expect.objectContaining({ alertTitle: 'add_record', success: true })
      );
      expect(deps.setOpenAlertDialog).toHaveBeenCalledWith(true);
    });

    it('edita con { id, data: body } y muestra alerta de actualización', async () => {
      const { deps, save } = setup();

      await save({ id: 8, body: { name: 'Annex' } });

      expect(deps.updateWarehouseById).toHaveBeenCalledWith({
        id: 8,
        data: { name: 'Annex' },
      });
      expect(deps.createWarehouse).not.toHaveBeenCalled();
      expect(deps.setAlertProps).toHaveBeenCalledWith(
        expect.objectContaining({ alertTitle: 'update_record' })
      );
    });

    it('ante error no muestra alerta ni cierra el diálogo', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const { deps, save } = setup({
        createWarehouse: vi.fn(() => unwrapFail({ message: 'boom' })),
      });

      await save({ name: 'Main' });

      expect(deps.setAlertProps).not.toHaveBeenCalled();
      expect(deps.setOpenAlertDialog).not.toHaveBeenCalled();
      expect(deps.setOpenDialog).not.toHaveBeenCalled();
      console.error.mockRestore();
    });
  });

  describe('makeDeleteHandler', () => {
    const setup = (overrides = {}) => {
      const deps = {
        t,
        deleteWarehouseById: vi.fn(() => unwrapOk({})),
        setAlertProps: vi.fn(),
        setOpenAlertDialog: vi.fn(),
        setOpenDialog: vi.fn(),
        ...overrides,
      };
      return { deps, remove: makeDeleteHandler(deps) };
    };

    it('prepara la confirmación antes de borrar', async () => {
      const { deps, remove } = setup();

      await remove(4);

      expect(deps.setAlertProps).toHaveBeenCalledWith(
        expect.objectContaining({
          alertTitle: 'delete_record',
          cancel: true,
          destructive: true,
          onDelete: expect.any(Function),
        })
      );
      expect(deps.setOpenAlertDialog).toHaveBeenCalledWith(true);
      expect(deps.deleteWarehouseById).not.toHaveBeenCalled();
    });

    it('al confirmar borra y muestra alerta de borrado', async () => {
      const { deps, remove } = setup();
      await remove(4);

      const { onDelete } = deps.setAlertProps.mock.calls[0][0];
      await onDelete();

      expect(deps.deleteWarehouseById).toHaveBeenCalledWith(4);
      expect(deps.setAlertProps).toHaveBeenLastCalledWith(
        expect.objectContaining({ alertMessage: 'deleted_successfully' })
      );
    });

    it('si el borrado falla no muestra la alerta de éxito', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const { deps, remove } = setup({
        deleteWarehouseById: vi.fn(() => unwrapFail({ message: 'boom' })),
      });
      await remove(4);
      const callsBefore = deps.setAlertProps.mock.calls.length;

      const { onDelete } = deps.setAlertProps.mock.calls[0][0];
      await onDelete();

      expect(deps.setAlertProps.mock.calls.length).toBe(callsBefore);
      console.error.mockRestore();
    });
  });
});
