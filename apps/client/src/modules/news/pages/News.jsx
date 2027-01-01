import { useTranslation } from 'react-i18next';

import { BackDashBoard } from '@/components/backDash/BackDashBoard';
import AlertDialogComponent from '@/components/alertDialog/AlertDialog';
import { Spinner } from '@/components/loader/Spinner';

import { NewsFiltersForm } from '../components/NewsFiltersForm';
import { NewsDatatable } from '../components/NewsDatatable';
import { NewsDialog } from '../components/NewsDialog';
import { useNewsPage } from '../hooks/useNewsPage';
import {
  makeDeleteHandler,
  makeFilterHandlers,
  makeSaveHandler,
} from '../utils/newsHandlers';

/** Static page layout for the news module. */
const buildNewsLayout = ({
  t,
  page,
  filterHandlers,
  saveHandler,
  deleteHandler,
}) => (
  <>
    <BackDashBoard link={'/home'} moduleName={t('news')} />
    <div className="relative">
      {page.isLoadingPage && <Spinner />}

      <div className="grid grid-cols-2 grid-rows-4 gap-4 md:grid-cols-5">
        <div className="col-span-2 row-span-1 md:col-span-5">
          <NewsFiltersForm
            onSubmit={filterHandlers.handleSubmitFilters}
            setActionDialog={page.setActionDialog}
            setOpenDialog={page.setOpenDialog}
            datastatus={page.datastatus}
          />
        </div>
        <div className="flex flex-wrap w-full col-span-2 row-span-3 row-start-2 md:col-span-5">
          <NewsDatatable
            dataNews={page.dataNews}
            setSelectedRow={page.setSelectedRow}
            setOpenDialog={page.setOpenDialog}
            setActionDialog={page.setActionDialog}
            pagination={page.pagination}
            onPaginationChange={page.setPagination}
          />
        </div>
        <NewsDialog
          openDialog={page.openDialog}
          setSelectedRow={page.setSelectedRow}
          selectedRow={page.selectedRow}
          setOpenDialog={page.setOpenDialog}
          actionDialog={page.actionDialog}
          datastatus={page.datastatus}
          onCreateUpdate={saveHandler}
          onDeleteById={deleteHandler}
        />

        <AlertDialogComponent
          openAlertDialog={page.openAlertDialog}
          setOpenAlertDialog={page.setOpenAlertDialog}
          alertProps={page.alertProps}
        />
      </div>
    </div>
  </>
);

const News = () => {
  const { t } = useTranslation();
  const page = useNewsPage();

  const filterHandlers = makeFilterHandlers({
    setPagination: page.setPagination,
    setFilters: page.setFilters,
  });
  const saveHandler = makeSaveHandler({
    t,
    updateNewById: page.updateNewById,
    createNew: page.createNew,
    setAlertProps: page.setAlertProps,
    setOpenAlertDialog: page.setOpenAlertDialog,
    setOpenDialog: page.setOpenDialog,
  });
  const deleteHandler = makeDeleteHandler({
    t,
    deleteNewById: page.deleteNewById,
    setAlertProps: page.setAlertProps,
    setOpenAlertDialog: page.setOpenAlertDialog,
    setOpenDialog: page.setOpenDialog,
  });

  return buildNewsLayout({
    t,
    page,
    filterHandlers,
    saveHandler,
    deleteHandler,
  });
};

export default News;
