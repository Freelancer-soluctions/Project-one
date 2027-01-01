import {
  buildConfirmDeleteAlertProps,
  buildDeletedAlertProps,
  buildSuccessAlertProps,
} from './alertProps';

/** Filter setter handlers sharing a single setFilters updater. */
export const makeFilterSetters = (setFilters) => ({
  handleSearchChange: (value) =>
    setFilters((prev) => ({ ...prev, searchTerm: value })),
  handleStatusChange: (value) =>
    setFilters((prev) => ({ ...prev, statusCode: value })),
  handleFavoriteFilter: (value) =>
    setFilters((prev) => ({ ...prev, isFavorite: value })),
  handleScopeChange: (value) =>
    setFilters((prev) => ({ ...prev, scope: value })),
});

/** Hashtag CRUD handlers; failures are logged, not thrown. */
export const makeHashtagHandlers = ({
  createHashtag,
  updateHashtag,
  deleteHashtag,
}) => ({
  handleCreateHashtag: async ({ name }) => {
    try {
      await createHashtag({ name }).unwrap();
    } catch (error) {
      console.error('Error creating hashtag:', error);
    }
  },
  handleEditHashtag: async ({ id, name }) => {
    try {
      await updateHashtag({ id, body: { name } }).unwrap();
    } catch (error) {
      console.error('Error updating hashtag:', error);
    }
  },
  handleDeleteHashtag: async ({ id }) => {
    try {
      await deleteHashtag(id).unwrap();
    } catch (error) {
      console.error('Error deleting hashtag:', error);
    }
  },
});

/**
 * Create/edit handlers that show a success alert, plus the filter-reset
 * and hashtag-selection handlers.
 */
export const makeNoteMutationHandlers = ({ t, page }) => ({
  handleReset: () => {
    page.setFilters({
      searchTerm: '',
      statusCode: '',
      isFavorite: false,
      scope: 'mine',
    });
    page.setSelectedHashtagIds([]);
  },

  handleCreateNote: async ({
    title,
    content,
    status,
    hashtagIds,
    isFavorite,
  }) => {
    await page
      .createNote({
        title,
        content,
        columnId: status.id,
        hashtagIds,
        isFavorite,
      })
      .unwrap();

    page.setAlertProps(
      buildSuccessAlertProps({
        t,
        titleKey: 'add_record',
        messageKey: 'added_successfully',
        setOpenAlertDialog: page.setOpenAlertDialog,
      })
    );
    page.setOpenAlertDialog(true);
  },

  handleEditNote: async ({ id, body }) => {
    if (Object.keys(body).length > 0) {
      await page.updateNoteById({ id, body }).unwrap();
    }

    page.setAlertProps(
      buildSuccessAlertProps({
        t,
        titleKey: 'update_record',
        messageKey: 'updated_successfully',
        setOpenAlertDialog: page.setOpenAlertDialog,
      })
    );
    page.setOpenAlertDialog(true);
  },

  handleHashtagSelectionChange: (ids) => {
    page.setSelectedHashtagIds(ids);
    page.setFilters((prev) => ({
      ...prev,
      hashtagId: ids.length > 0 ? ids : undefined,
    }));
  },
});

/** Delete-confirmation handler for a note. */
export const makeDeleteNoteHandler =
  ({ t, deleteNoteById, setAlertProps, setOpenAlertDialog }) =>
  async (noteId) => {
    setAlertProps(
      buildConfirmDeleteAlertProps({
        t,
        onDelete: async () => {
          try {
            await deleteNoteById(noteId).unwrap();

            setAlertProps(buildDeletedAlertProps({ t, setOpenAlertDialog }));
            setOpenAlertDialog(true);
          } catch (err) {
            console.error('Error deleting:', err);
          }
        },
      })
    );
    setOpenAlertDialog(true);
  };

/** Drag-and-drop handlers for moving notes between columns. */
export const buildDragHandlers = ({ dataNotes, updateNoteColumId }) => ({
  handleDragStart: (e, noteId, sourceColumnCode) => {
    e.dataTransfer.setData(
      'application/json',
      JSON.stringify({ noteId, sourceColumnCode })
    );
  },
  handleDragOver: (e) => {
    const types = Array.from(e.dataTransfer.types);
    if (types.includes('application/json')) {
      e.preventDefault();
    }
  },
  handleDrop: async (e, targetColumnCode) => {
    e.preventDefault();

    const raw = e.dataTransfer.getData('application/json');
    if (!raw) return;

    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      return;
    }

    const { noteId, sourceColumnCode } = data;
    if (!noteId || !sourceColumnCode) return;

    if (sourceColumnCode === targetColumnCode) return;

    const sourceColumn = dataNotes?.data.find(
      (col) => col.code === sourceColumnCode
    );
    const targetColumn = dataNotes?.data.find(
      (col) => col.code === targetColumnCode
    );
    const noteToMove = sourceColumn?.notes.find((note) => note.id === noteId);

    if (!noteToMove) return dataNotes?.data;

    await updateNoteColumId({
      id: noteToMove.id,
      columnId: targetColumn.id,
    }).unwrap();
  },
});
