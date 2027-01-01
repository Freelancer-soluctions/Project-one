import { describe, it, expect, vi } from 'vitest';

import {
  makeFilterHandlers,
  makeFormHandlers,
} from './settingsProductCategoriesHandlers';

describe('settingsProductCategories handlers', () => {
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

  it('makeFormHandlers abre y cierra el formulario', () => {
    const setShowForm = vi.fn();
    const setSelectedRow = vi.fn();
    const handlers = makeFormHandlers({ setShowForm, setSelectedRow });

    handlers.handleCategory({ id: 1 });
    expect(setShowForm).toHaveBeenCalledWith(true);
    expect(setSelectedRow).toHaveBeenCalledWith({ id: 1 });

    handlers.handleCloseForm();
    expect(setShowForm).toHaveBeenLastCalledWith(false);
    expect(setSelectedRow).toHaveBeenLastCalledWith(null);
  });
});
