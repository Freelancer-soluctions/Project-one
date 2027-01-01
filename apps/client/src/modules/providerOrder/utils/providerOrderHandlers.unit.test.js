import { describe, it, expect, vi } from 'vitest';

import {
  makeConvertHandler,
  makeDeleteHandler,
  makeDialogHandlers,
  makeFilterHandlers,
  makeSaveHandler,
} from './providerOrderHandlers';

const t = (key) => key;
const unwrapOk = (value) => ({ unwrap: () => Promise.resolve(value) });

describe('providerOrder handlers', () => {
  it('makeFilterHandlers resetea pageIndex a 0 y aplica los filtros', () => {
    const setPagination = vi.fn();
    const setFilters = vi.fn();
    const handlers = makeFilterHandlers({ setPagination, setFilters });

    handlers.handleSubmitFilters({ status: 'PENDING' });

    expect(
      setPagination.mock.calls[0][0]({ pageIndex: 2, pageSize: 20 })
    ).toEqual({ pageIndex: 0, pageSize: 20 });
    expect(setFilters).toHaveBeenCalledWith({ status: 'PENDING' });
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
    expect(setActionDialog).toHaveBeenCalledWith('add_provider_order');
    handlers.handleEditDialog({ id: 1 });
    expect(setSelectedRow).toHaveBeenCalledWith({ id: 1 });
    handlers.handleCloseDialog();
    expect(setSelectedRow).toHaveBeenLastCalledWith({});
  });

  it('makeSaveHandler crea la orden y muestra alerta', async () => {
    const createProviderOrder = vi.fn(() => unwrapOk({}));
    const setOpenAlertDialog = vi.fn();
    const handler = makeSaveHandler({
      t,
      updateProviderOrderById: vi.fn(),
      createProviderOrder,
      setAlertProps: vi.fn(),
      setOpenAlertDialog,
      setOpenDialog: vi.fn(),
    });

    await handler({ supplierId: 1 });

    expect(createProviderOrder).toHaveBeenCalledWith({ supplierId: 1 });
    expect(setOpenAlertDialog).toHaveBeenCalledWith(true);
  });

  it('makeConvertHandler convierte la orden y muestra alerta', async () => {
    const convertProviderOrderToPurchase = vi.fn(() => unwrapOk({}));
    const setOpenAlertDialog = vi.fn();
    const handler = makeConvertHandler({
      t,
      convertProviderOrderToPurchase,
      setAlertProps: vi.fn(),
      setOpenAlertDialog,
      setOpenDialog: vi.fn(),
    });

    await handler(7);

    expect(convertProviderOrderToPurchase).toHaveBeenCalledWith(7);
    expect(setOpenAlertDialog).toHaveBeenCalledWith(true);
  });

  it('makeDeleteHandler confirma, borra y muestra alerta', async () => {
    const deleteProviderOrderById = vi.fn(() => unwrapOk({}));
    const setAlertProps = vi.fn();
    const handler = makeDeleteHandler({
      t,
      deleteProviderOrderById,
      setAlertProps,
      setOpenAlertDialog: vi.fn(),
      setOpenDialog: vi.fn(),
    });

    await handler(4);
    await setAlertProps.mock.calls[0][0].onDelete();

    expect(deleteProviderOrderById).toHaveBeenCalledWith(4);
    expect(setAlertProps).toHaveBeenLastCalledWith(
      expect.objectContaining({ alertMessage: 'deleted_successfully' })
    );
  });
});
