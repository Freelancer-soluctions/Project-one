import { describe, it, expect, vi, beforeEach } from 'vitest';

import {
  makeDeleteHandler,
  makeFilterHandlers,
  makeSaveHandler,
} from './newsHandlers';

const t = (key) => key;
const unwrapOk = (value) => ({ unwrap: () => Promise.resolve(value) });
const unwrapFail = (error) => ({ unwrap: () => Promise.reject(error) });

describe('news handlers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('makeFilterHandlers', () => {
    it('resetea pageIndex a 0 y aplica los filtros nuevos', () => {
      const setPagination = vi.fn();
      const setFilters = vi.fn();
      const handlers = makeFilterHandlers({ setPagination, setFilters });

      handlers.handleSubmitFilters({ description: 'x' });

      const updater = setPagination.mock.calls[0][0];
      expect(updater({ pageIndex: 3, pageSize: 20 })).toEqual({
        pageIndex: 0,
        pageSize: 20,
      });
      expect(setFilters).toHaveBeenCalledWith({ description: 'x' });
    });
  });

  describe('makeSaveHandler', () => {
    const setup = () => {
      const updateNewById = vi.fn(() => unwrapOk({}));
      const createNew = vi.fn(() => unwrapOk({}));
      const setAlertProps = vi.fn();
      const setOpenAlertDialog = vi.fn();
      const setOpenDialog = vi.fn();
      const handlers = makeSaveHandler({
        t,
        updateNewById,
        createNew,
        setAlertProps,
        setOpenAlertDialog,
        setOpenDialog,
      });
      return {
        handlers,
        updateNewById,
        createNew,
        setAlertProps,
        setOpenAlertDialog,
      };
    };

    it('crea con el resultado del formulario y muestra alerta de alta', async () => {
      const { handlers, createNew, setOpenAlertDialog } = setup();

      await handlers({ description: 'nuevo' });

      expect(createNew).toHaveBeenCalledWith({ description: 'nuevo' });
      expect(setOpenAlertDialog).toHaveBeenCalledWith(true);
    });

    it('edita con { id, data: body } y muestra alerta de actualización', async () => {
      const { handlers, updateNewById, setOpenAlertDialog } = setup();

      await handlers({ id: 5, body: { description: 'editado' } });

      expect(updateNewById).toHaveBeenCalledWith({
        id: 5,
        data: { description: 'editado' },
      });
      expect(setOpenAlertDialog).toHaveBeenCalledWith(true);
    });

    it('ante error muestra la alerta destructiva', async () => {
      const { handlers, createNew, setAlertProps, setOpenAlertDialog } =
        setup();
      createNew.mockReturnValueOnce(unwrapFail(new Error('fail')));
      const consoleSpy = vi
        .spyOn(console, 'error')
        .mockImplementation(() => {});

      await handlers({ description: 'x' });

      expect(setAlertProps).toHaveBeenCalledWith(
        expect.objectContaining({ variantSuccess: 'destructive' })
      );
      expect(setOpenAlertDialog).toHaveBeenCalledWith(true);
      consoleSpy.mockRestore();
    });
  });

  describe('makeDeleteHandler', () => {
    it('al confirmar borra y muestra alerta de borrado', async () => {
      const deleteNewById = vi.fn(() => unwrapOk({}));
      const setAlertProps = vi.fn();
      const setOpenAlertDialog = vi.fn();
      const setOpenDialog = vi.fn();
      const handler = makeDeleteHandler({
        t,
        deleteNewById,
        setAlertProps,
        setOpenAlertDialog,
        setOpenDialog,
      });

      await handler(9);

      const confirmProps = setAlertProps.mock.calls[0][0];
      await confirmProps.onDelete();

      expect(deleteNewById).toHaveBeenCalledWith(9);
      expect(setAlertProps).toHaveBeenLastCalledWith(
        expect.objectContaining({ alertMessage: 'deleted_successfully' })
      );
    });
  });
});
