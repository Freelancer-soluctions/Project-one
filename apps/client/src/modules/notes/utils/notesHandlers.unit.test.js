import { describe, expect, it, vi } from 'vitest';

import {
  buildDragHandlers,
  makeDeleteNoteHandler,
  makeFilterSetters,
  makeNoteMutationHandlers,
} from './notesHandlers';

const t = (key) => key;

describe('makeFilterSetters', () => {
  it('handleSearchChange actualiza solo searchTerm', () => {
    const setFilters = vi.fn();
    makeFilterSetters(setFilters).handleSearchChange('hola');

    const updater = setFilters.mock.calls[0][0];
    expect(updater({ searchTerm: '', scope: 'mine' })).toEqual({
      searchTerm: 'hola',
      scope: 'mine',
    });
  });
});

describe('makeNoteMutationHandlers', () => {
  it('handleReset restablece filtros por defecto y limpia hashtags', () => {
    const page = {
      setFilters: vi.fn(),
      setSelectedHashtagIds: vi.fn(),
    };
    makeNoteMutationHandlers({ t, page }).handleReset();

    expect(page.setFilters).toHaveBeenCalledWith({
      searchTerm: '',
      statusCode: '',
      isFavorite: false,
      scope: 'mine',
    });
    expect(page.setSelectedHashtagIds).toHaveBeenCalledWith([]);
  });
});

describe('buildDragHandlers', () => {
  const dataNotes = {
    data: [
      { code: 'TODO', id: 1, notes: [{ id: 10 }] },
      { code: 'DONE', id: 2, notes: [] },
    ],
  };

  it('handleDrop mueve la nota a la columna destino con su id', async () => {
    const updateNoteColumId = vi.fn(() => ({ unwrap: async () => ({}) }));
    const drag = buildDragHandlers({ dataNotes, updateNoteColumId });

    const event = {
      preventDefault: vi.fn(),
      dataTransfer: {
        getData: () => JSON.stringify({ noteId: 10, sourceColumnCode: 'TODO' }),
      },
    };
    await drag.handleDrop(event, 'DONE');

    expect(updateNoteColumId).toHaveBeenCalledWith({ id: 10, columnId: 2 });
  });

  it('handleDrop ignora el drop en la misma columna', async () => {
    const updateNoteColumId = vi.fn();
    const drag = buildDragHandlers({ dataNotes, updateNoteColumId });

    await drag.handleDrop(
      {
        preventDefault: vi.fn(),
        dataTransfer: {
          getData: () =>
            JSON.stringify({ noteId: 10, sourceColumnCode: 'TODO' }),
        },
      },
      'TODO'
    );

    expect(updateNoteColumId).not.toHaveBeenCalled();
  });
});

describe('makeDeleteNoteHandler', () => {
  it('al confirmar borra la nota y muestra la alerta de borrado', async () => {
    const deleteNoteById = vi.fn(() => ({ unwrap: async () => ({}) }));
    const setAlertProps = vi.fn();
    const setOpenAlertDialog = vi.fn();
    const remove = makeDeleteNoteHandler({
      t,
      deleteNoteById,
      setAlertProps,
      setOpenAlertDialog,
    });

    await remove(33);

    const confirm = setAlertProps.mock.calls[0][0];
    expect(confirm).toMatchObject({
      alertTitle: 'delete_record',
      cancel: true,
    });

    await confirm.onDelete();

    expect(deleteNoteById).toHaveBeenCalledWith(33);
    expect(setAlertProps.mock.calls[1][0]).toMatchObject({
      alertMessage: 'deleted_successfully',
      success: true,
    });
  });
});
