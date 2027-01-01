import { useTranslation } from 'react-i18next';

import { BackDashBoard } from '@/components/backDash/BackDashBoard';
import { Spinner } from '@/components/loader/Spinner';
import AlertDialogComponent from '@/components/alertDialog/AlertDialog';

import { NotesFilters } from '../components/NotesFilters';
import { NotesColumn } from '../components/NotesColumn';
import { NotesCreateDialog } from '../components/NotesCreateDialog';
import { useNotesPage } from '../hooks/useNotesPage';
import {
  buildDragHandlers,
  makeDeleteNoteHandler,
  makeFilterSetters,
  makeHashtagHandlers,
  makeNoteMutationHandlers,
} from '../utils/notesHandlers';

export default function Notes() {
  const { t } = useTranslation();
  const page = useNotesPage();

  const filterHandlers = makeFilterSetters(page.setFilters);
  const hashtagHandlers = makeHashtagHandlers({
    createHashtag: page.createHashtag,
    updateHashtag: page.updateHashtag,
    deleteHashtag: page.deleteHashtag,
  });
  const dragHandlers = buildDragHandlers({
    dataNotes: page.dataNotes,
    updateNoteColumId: page.updateNoteColumId,
  });
  const noteHandlers = {
    ...makeNoteMutationHandlers({ t, page }),
    handleDeleteNote: makeDeleteNoteHandler({
      t,
      deleteNoteById: page.deleteNoteById,
      setAlertProps: page.setAlertProps,
      setOpenAlertDialog: page.setOpenAlertDialog,
    }),
  };

  return (
    <>
      <BackDashBoard link={'/home'} moduleName={t('notes')} />
      <div className="relative w-full px-4">
        {page.isLoadingPage && <Spinner />}
        <div className="w-full space-y-6">
          <div className="col-span-2 row-span-1 md:col-span-5">
            <NotesFilters
              onSearch={filterHandlers.handleSearchChange}
              onSearchStatus={filterHandlers.handleStatusChange}
              onFavoriteFilter={filterHandlers.handleFavoriteFilter}
              filters={page.filters}
              handleReset={noteHandlers.handleReset}
              setOpen={page.setOpen}
              selectedHashtagIds={page.selectedHashtagIds}
              onHashtagSelectionChange={
                noteHandlers.handleHashtagSelectionChange
              }
              onCreateHashtag={hashtagHandlers.handleCreateHashtag}
              onEditHashtag={hashtagHandlers.handleEditHashtag}
              onDeleteHashtag={hashtagHandlers.handleDeleteHashtag}
              onScopeChange={filterHandlers.handleScopeChange}
              scope={page.filters.scope}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <NotesCreateDialog
              onCreateNote={noteHandlers.handleCreateNote}
              open={page.open}
              setOpen={page.setOpen}
            />
          </div>
          <div className="flex flex-col md:flex-row gap-6 p-4 min-h-[700px] w-full">
            <NotesColumn
              data={page.dataNotes?.data}
              onDragStart={dragHandlers.handleDragStart}
              onDragOver={dragHandlers.handleDragOver}
              onDrop={dragHandlers.handleDrop}
              onDeleteNote={noteHandlers.handleDeleteNote}
              onEditNote={noteHandlers.handleEditNote}
            />
          </div>
          <AlertDialogComponent
            openAlertDialog={page.openAlertDialog}
            setOpenAlertDialog={page.setOpenAlertDialog}
            alertProps={page.alertProps}
          />
        </div>
      </div>
    </>
  );
}
