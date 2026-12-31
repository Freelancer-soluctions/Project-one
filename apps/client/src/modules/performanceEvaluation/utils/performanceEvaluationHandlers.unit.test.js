import { describe, it, expect, vi } from 'vitest';

import {
  makeDeleteHandler,
  makeDialogHandlers,
  makeFilterHandlers,
  makeSaveHandler,
} from './performanceEvaluationHandlers';

const t = (key) => key;
const unwrapOk = (value) => ({ unwrap: () => Promise.resolve(value) });

describe('performanceEvaluation handlers', () => {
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
    expect(setActionDialog).toHaveBeenCalledWith('add_evaluation');
    handlers.handleEditDialog({ id: 1 });
    expect(setSelectedRow).toHaveBeenCalledWith({ id: 1 });
    handlers.handleCloseDialog();
    expect(setSelectedRow).toHaveBeenLastCalledWith({});
  });

  it('makeSaveHandler edita con { id, data }', async () => {
    const updateEvaluationById = vi.fn(() => unwrapOk({}));
    const setOpenAlertDialog = vi.fn();
    const handler = makeSaveHandler({
      t,
      updateEvaluationById,
      createEvaluation: vi.fn(),
      setAlertProps: vi.fn(),
      setOpenAlertDialog,
      setOpenDialog: vi.fn(),
    });

    await handler({ id: 2, body: { score: 5 } });

    expect(updateEvaluationById).toHaveBeenCalledWith({
      id: 2,
      data: { score: 5 },
    });
  });

  it('makeDeleteHandler confirma, borra y muestra alerta', async () => {
    const deleteEvaluationById = vi.fn(() => unwrapOk({}));
    const setAlertProps = vi.fn();
    const handler = makeDeleteHandler({
      t,
      deleteEvaluationById,
      setAlertProps,
      setOpenAlertDialog: vi.fn(),
      setOpenDialog: vi.fn(),
    });

    await handler(4);
    await setAlertProps.mock.calls[0][0].onDelete();

    expect(deleteEvaluationById).toHaveBeenCalledWith(4);
    expect(setAlertProps).toHaveBeenLastCalledWith(
      expect.objectContaining({ alertMessage: 'deleted_successfully' })
    );
  });
});
