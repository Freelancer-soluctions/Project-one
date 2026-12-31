import { describe, it, expect, vi } from 'vitest';

import { makeSaveHandler, toProductPayload } from './productsFormsHandlers';
import { makeFilterHandlers } from './productsHandlers';

const t = (key) => key;
const unwrapOk = (value) => ({ unwrap: () => Promise.resolve(value) });

describe('products handlers', () => {
  it('makeFilterHandlers resetea pageIndex a 0 y aplica los filtros', () => {
    const setPagination = vi.fn();
    const setFilters = vi.fn();
    const handlers = makeFilterHandlers({ setPagination, setFilters });

    handlers.handleSubmitFilters({ name: 'x' });

    expect(
      setPagination.mock.calls[0][0]({ pageIndex: 2, pageSize: 20 })
    ).toEqual({ pageIndex: 0, pageSize: 20 });
    expect(setFilters).toHaveBeenCalledWith({ name: 'x' });
  });

  it('toProductPayload mapea catálogos a ids', () => {
    expect(
      toProductPayload({
        name: 'A',
        barcode: '123',
        category: { id: 1 },
        status: { id: 2 },
        provider: { id: 3 },
      })
    ).toMatchObject({
      name: 'A',
      barCode: '123',
      productCategoryId: 1,
      productStatusId: 2,
      productProviderId: 3,
    });
  });

  it('makeSaveHandler crea el producto y navega al confirmar', async () => {
    const saveProduct = vi.fn(() => unwrapOk({}));
    const navigate = vi.fn();
    const setOpenAlertDialog = vi.fn();
    const setAlertProps = vi.fn();
    const handler = makeSaveHandler({
      t,
      updateProductById: vi.fn(),
      saveProduct,
      setAlertProps,
      setOpenAlertDialog,
      navigate,
    });

    await handler({ name: 'P', category: { id: 1 } });

    expect(saveProduct).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'P', productCategoryId: 1 })
    );
    expect(setOpenAlertDialog).toHaveBeenCalledWith(true);
    setAlertProps.mock.calls[0][0].onSuccess();
    expect(navigate).toHaveBeenCalledWith('/home/products');
  });
});
