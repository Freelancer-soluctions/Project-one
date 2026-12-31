import { describe, it, expect, vi } from 'vitest';

import {
  makeDeleteHandler,
  makeFilterHandlers,
  makeSaveHandler,
} from './usersHandlers';

const t = (key) => key;
const unwrapOk = (value) => ({ unwrap: () => Promise.resolve(value) });

describe('users handlers', () => {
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

  it('makeSaveHandler envía solo campos dirty mapeados', async () => {
    const updateUserById = vi.fn(() => unwrapOk({}));
    const navigate = vi.fn();
    const handler = makeSaveHandler({
      t,
      updateUserById,
      selectedRow: { id: 9 },
      setAlertProps: vi.fn(),
      setOpenAlertDialog: vi.fn(),
      navigate,
    });

    await handler({ email: 'a@b.c', roles: { id: 2 }, status: { id: 1 } });

    expect(updateUserById).toHaveBeenCalledWith({
      id: 9,
      data: { email: 'a@b.c', roleId: 2, statusId: 1 },
    });
  });

  it('makeDeleteHandler confirma, borra y muestra alerta', async () => {
    const deleteUserById = vi.fn(() => unwrapOk({}));
    const setAlertProps = vi.fn();
    const handler = makeDeleteHandler({
      t,
      deleteUserById,
      setAlertProps,
      setOpenAlertDialog: vi.fn(),
    });

    await handler(4);
    await setAlertProps.mock.calls[0][0].onDelete();

    expect(deleteUserById).toHaveBeenCalledWith(4);
    expect(setAlertProps).toHaveBeenLastCalledWith(
      expect.objectContaining({ alertMessage: 'deleted_successfully' })
    );
  });
});
