import { useTranslation } from 'react-i18next';

import { BackDashBoard } from '@/components/backDash/BackDashBoard';
import AlertDialogComponent from '@/components/alertDialog/AlertDialog';
import { Spinner } from '@/components/loader/Spinner';

import { ExpensesFiltersForm } from '../components/ExpensesFiltersForm';
import { ExpensesDatatable } from '../components/ExpensesDatatable';
import { ExpensesDialog } from '../components/ExpensesDialog';
import { useExpensesPage } from '../hooks/useExpensesPage';
import {
  makeDeleteHandler,
  makeDialogHandlers,
  makeFilterHandlers,
  makeSaveHandler,
} from '../utils/expensesHandlers';

const Expenses = () => {
  const { t } = useTranslation();
  const page = useExpensesPage();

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
    updateExpenseById: page.updateExpenseById,
    createExpense: page.createExpense,
    setAlertProps: page.setAlertProps,
    setOpenAlertDialog: page.setOpenAlertDialog,
    setOpenDialog: page.setOpenDialog,
  });
  const deleteHandler = makeDeleteHandler({
    t,
    deleteExpenseById: page.deleteExpenseById,
    setAlertProps: page.setAlertProps,
    setOpenAlertDialog: page.setOpenAlertDialog,
    setOpenDialog: page.setOpenDialog,
  });

  return (
    <>
      <BackDashBoard link={'/home'} moduleName={t('expenses')} />
      <div className="relative">
        {page.isLoadingPage && <Spinner />}

        <div className="grid grid-cols-2 grid-rows-4 gap-4 md:grid-cols-5">
          {/* filters */}
          <div className="col-span-2 row-span-1 md:col-span-5">
            <ExpensesFiltersForm
              onSubmit={filterHandlers.handleSubmitFilters}
              onAddDialog={dialogHandlers.handleAddDialog}
            />
          </div>
          {/* Datatable */}
          <div className="flex flex-wrap w-full col-span-2 row-span-3 row-start-2 md:col-span-5">
            <ExpensesDatatable
              dataExpenses={page.dataExpenses}
              onEditDialog={dialogHandlers.handleEditDialog}
              pagination={page.pagination}
              onPaginationChange={page.setPagination}
            />
          </div>
          {/* Dialog */}
          <ExpensesDialog
            openDialog={page.openDialog}
            onCloseDialog={dialogHandlers.handleCloseDialog}
            selectedRow={page.selectedRow}
            onSubmit={saveHandler}
            onDeleteById={deleteHandler}
            actionDialog={page.actionDialog}
            providers={page.dataProviders?.data ?? page.dataProviders ?? []}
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
};

export default Expenses;
