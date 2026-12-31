import { describe, it, expect, vi } from 'vitest';

import {
  makeFilterHandlers,
  makeRemoveDetailHandler,
  makeSaveHandler,
  makeStatusHandlers,
} from './purchaseHandlers';

const t = (key) => key;
const unwrapOk = (value) => ({ unwrap: () => Promise.resolve(value) });

describe('purchase handlers', () => {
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

  it('makeStatusHandlers pide confirmación al cancelar', async () => {
    const updatePurchaseStatus = vi.fn(() => unwrapOk({}));
    const setAlertProps = vi.fn();
    const handlers = makeStatusHandlers({
      t,
      updatePurchaseStatus,
      updatePurchaseById: vi.fn(),
      setAlertProps,
      setOpenAlertDialog: vi.fn(),
      setOpenDialog: vi.fn(),
    });

    handlers.handleTransitionStatus({ id: 1 }, 'CANCELLED');

    const confirm = setAlertProps.mock.calls[0][0];
    await confirm.onDelete();

    expect(updatePurchaseStatus).toHaveBeenCalledWith({
      id: 1,
      data: { status: 'CANCELLED' },
    });
  });

  it('makeSaveHandler crea la compra y muestra alerta', async () => {
    const createPurchase = vi.fn(() => unwrapOk({}));
    const setOpenAlertDialog = vi.fn();
    const handler = makeSaveHandler({
      t,
      updatePurchaseById: vi.fn(),
      createPurchase,
      setAlertProps: vi.fn(),
      setOpenAlertDialog,
      setOpenDialog: vi.fn(),
    });

    await handler({ supplierId: 1 });

    expect(createPurchase).toHaveBeenCalledWith({ supplierId: 1 });
    expect(setOpenAlertDialog).toHaveBeenCalledWith(true);
  });

  it('makeRemoveDetailHandler elimina detalle local sin id', async () => {
    const setDetails = vi.fn();
    const handler = makeRemoveDetailHandler({
      t,
      deletePurchaseDetailById: vi.fn(),
      setDetails,
      setAlertProps: vi.fn(),
      setOpenAlertDialog: vi.fn(),
      navigate: vi.fn(),
    });
    const localItem = { productId: 1, name: 'x' };

    await handler(1, localItem);

    expect(setDetails).toHaveBeenCalled();
  });
});
