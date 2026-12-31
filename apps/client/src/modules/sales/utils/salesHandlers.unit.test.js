import { describe, it, expect, vi } from 'vitest';

import {
  makeFilterHandlers,
  makeSaveHandler,
  makeStatusHandlers,
} from './salesHandlers';

const t = (key) => key;
const unwrapOk = (value) => ({ unwrap: () => Promise.resolve(value) });

describe('sales handlers', () => {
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

  it('makeStatusHandlers pide confirmación al reembolsar', async () => {
    const updateSaleStatus = vi.fn(() => unwrapOk({}));
    const setAlertProps = vi.fn();
    const handlers = makeStatusHandlers({
      t,
      updateSaleStatus,
      updateSaleById: vi.fn(),
      setAlertProps,
      setOpenAlertDialog: vi.fn(),
      setOpenDialog: vi.fn(),
    });

    handlers.handleTransitionStatus({ id: 1 }, 'REFUNDED');

    const confirm = setAlertProps.mock.calls[0][0];
    await confirm.onDelete();

    expect(updateSaleStatus).toHaveBeenCalledWith({
      id: 1,
      data: { status: 'REFUNDED' },
    });
  });

  it('makeSaveHandler crea la venta y muestra alerta', async () => {
    const createSale = vi.fn(() => unwrapOk({}));
    const setOpenAlertDialog = vi.fn();
    const handler = makeSaveHandler({
      t,
      updateSaleById: vi.fn(),
      createSale,
      setAlertProps: vi.fn(),
      setOpenAlertDialog,
      setOpenDialog: vi.fn(),
    });

    await handler({ clientId: 1 });

    expect(createSale).toHaveBeenCalledWith({ clientId: 1 });
    expect(setOpenAlertDialog).toHaveBeenCalledWith(true);
  });
});
