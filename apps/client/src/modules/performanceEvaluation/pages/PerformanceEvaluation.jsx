import { useTranslation } from 'react-i18next';

import { BackDashBoard } from '@/components/backDash/BackDashBoard';
import AlertDialogComponent from '@/components/alertDialog/AlertDialog';
import { Spinner } from '@/components/loader/Spinner';

import { PerformanceEvaluationFiltersForm } from '../components/PerformanceEvaluationFiltersForm';
import { PerformanceEvaluationDatatable } from '../components/PerformanceEvaluationDatatable';
import { PerformanceEvaluationDialog } from '../components/PerformanceEvaluationDialog';
import { usePerformanceEvaluationPage } from '../hooks/usePerformanceEvaluationPage';
import {
  makeDeleteHandler,
  makeDialogHandlers,
  makeFilterHandlers,
  makeSaveHandler,
} from '../utils/performanceEvaluationHandlers';

/** Static page layout for the performance evaluation module. */
const buildEvaluationLayout = ({
  t,
  page,
  filterHandlers,
  dialogHandlers,
  saveHandler,
  deleteHandler,
}) => (
  <>
    <BackDashBoard link={'/home'} moduleName={t('performance_evaluation')} />
    <div className="relative">
      {page.isLoadingPage && <Spinner />}

      <div className="grid grid-cols-2 grid-rows-4 gap-4 md:grid-cols-5">
        <div className="col-span-2 row-span-1 md:col-span-5">
          <PerformanceEvaluationFiltersForm
            onSubmit={filterHandlers.handleSubmitFilters}
            onAddDialog={dialogHandlers.handleAddDialog}
            dataEmployees={page.dataEmployees.data}
          />
        </div>
        <div className="flex flex-wrap w-full col-span-2 row-span-3 row-start-2 md:col-span-5">
          <PerformanceEvaluationDatatable
            dataEvaluations={page.dataEvaluations}
            onEditDialog={dialogHandlers.handleEditDialog}
            pagination={page.pagination}
            onPaginationChange={page.setPagination}
          />
        </div>
        <PerformanceEvaluationDialog
          openDialog={page.openDialog}
          onCloseDialog={dialogHandlers.handleCloseDialog}
          selectedRow={page.selectedRow}
          onSubmit={saveHandler}
          onDeleteById={deleteHandler}
          actionDialog={page.actionDialog}
          dataEmployees={page.dataEmployees.data}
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

const PerformanceEvaluation = () => {
  const { t } = useTranslation();
  const page = usePerformanceEvaluationPage();

  const filterHandlers = makeFilterHandlers({
    setPagination: page.setPagination,
    setFilters: page.setFilters,
  });
  const dialogHandlers = makeDialogHandlers({
    t,
    setOpenDialog: page.setOpenDialog,
    setActionDialog: page.setActionDialog,
    setSelectedRow: page.setSelectedRow,
  });
  const saveHandler = makeSaveHandler({
    t,
    updateEvaluationById: page.updateEvaluationById,
    createEvaluation: page.createEvaluation,
    setAlertProps: page.setAlertProps,
    setOpenAlertDialog: page.setOpenAlertDialog,
    setOpenDialog: page.setOpenDialog,
  });
  const deleteHandler = makeDeleteHandler({
    t,
    deleteEvaluationById: page.deleteEvaluationById,
    setAlertProps: page.setAlertProps,
    setOpenAlertDialog: page.setOpenAlertDialog,
    setOpenDialog: page.setOpenDialog,
  });

  return buildEvaluationLayout({
    t,
    page,
    filterHandlers,
    dialogHandlers,
    saveHandler,
    deleteHandler,
  });
};

export default PerformanceEvaluation;
