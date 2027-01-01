import { describe, it, expect, vi } from 'vitest';

import {
  makeDeleteHandler,
  makeDialogHandlers,
  makeFilterHandlers,
  makeSaveHandler,
  toCreateStockPayload,
} from './stockHandlers';

const t = (key) => key;
const unwrapOk = (value) => ({ unwrap: () => Promise.resolve(value) });

describe('stock handlers', () => {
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

  it('toCreateStockPayload convierte campos numéricos', () => {
    expect(
      toCreateStockPayload({
        quantity: '5',
        minimum: '2',
        maximum: '',
        productId: '3',
        warehouseId: '4',
        unitCost: '',
      })
    ).toMatchObject({
      quantity: 5,
      minimum: 2,
      maximum: null,
      productId: 3,
      warehouseId: 4,
      unitCost: null,
    });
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
    expect(setActionDialog).toHaveBeenCalledWith('add_stock');
    handlers.handleEditDialog({ id: 1 });
    expect(setSelectedRow).toHaveBeenCalledWith({ id: 1 });
    handlers.handleCloseDialog();
    expect(setSelectedRow).toHaveBeenLastCalledWith({});
  });

  it('makeSaveHandler crea el stock y muestra alerta', async () => {
    const createStock = vi.fn(() => unwrapOk({}));
    const setOpenAlertDialog = vi.fn();
    const handler = makeSaveHandler({
      t,
      updateStockById: vi.fn(),
      createStock,
      setAlertProps: vi.fn(),
      setOpenAlertDialog,
      setOpenDialog: vi.fn(),
    });

    await handler({
      quantity: '1',
      minimum: '1',
      productId: '1',
      warehouseId: '1',
    });

    expect(createStock).toHaveBeenCalled();
    expect(setOpenAlertDialog).toHaveBeenCalledWith(true);
  });

  it('makeDeleteHandler confirma, borra y muestra alerta', async () => {
    const deleteStockById = vi.fn(() => unwrapOk({}));
    const setAlertProps = vi.fn();
    const handler = makeDeleteHandler({
      t,
      deleteStockById,
      setAlertProps,
      setOpenAlertDialog: vi.fn(),
      setOpenDialog: vi.fn(),
    });

    await handler(4);
    await setAlertProps.mock.calls[0][0].onDelete();

    expect(deleteStockById).toHaveBeenCalledWith(4);
    expect(setAlertProps).toHaveBeenLastCalledWith(
      expect.objectContaining({ alertMessage: 'deleted_successfully' })
    );
  });
});
