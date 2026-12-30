import { useTranslation } from 'react-i18next';

import { BackDashBoard } from '@/components/backDash/BackDashBoard';
import AlertDialogComponent from '@/components/alertDialog/AlertDialog';
import { Spinner } from '@/components/loader/Spinner';

import { EmployeesFiltersForm } from '../components/EmployeesFiltersForm';
import { EmployeesDatatable } from '../components/EmployeesDatatable';
import { EmployeesDialog } from '../components/EmployeesDialog';
import { useEmployeesPage } from '../hooks/useEmployeesPage';
import {
  makeDeleteHandler,
  makeDialogHandlers,
  makeFilterHandlers,
  makeSaveHandler,
} from '../utils/employeesHandlers';

const Employees = () => {
  const { t } = useTranslation();
  const page = useEmployeesPage();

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
    updateEmployeeById: page.updateEmployeeById,
    createEmployee: page.createEmployee,
    setAlertProps: page.setAlertProps,
    setOpenAlertDialog: page.setOpenAlertDialog,
    setOpenDialog: page.setOpenDialog,
  });
  const deleteHandler = makeDeleteHandler({
    t,
    deleteEmployeeById: page.deleteEmployeeById,
    setAlertProps: page.setAlertProps,
    setOpenAlertDialog: page.setOpenAlertDialog,
    setOpenDialog: page.setOpenDialog,
  });

  return (
    <>
      <BackDashBoard link={'/home'} moduleName={t('employees')} />
      <div className="relative">
        {/* Show spinner when loading or fetching */}
        {page.isLoadingPage && <Spinner />}

        <div className="grid grid-cols-2 grid-rows-4 gap-4 md:grid-cols-5">
          {/* filters */}
          <div className="col-span-2 row-span-1 md:col-span-5">
            <EmployeesFiltersForm
              onSubmit={filterHandlers.handleSubmitFilters}
              onAddDialog={dialogHandlers.handleAddDialog}
            />
          </div>
          {/* Datatable */}
          <div className="flex flex-wrap w-full col-span-2 row-span-3 row-start-2 md:col-span-5">
            <EmployeesDatatable
              dataEmployees={page.dataEmployees}
              onEditDialog={dialogHandlers.handleEditDialog}
              pagination={page.pagination}
              onPaginationChange={page.setPagination}
            />
          </div>
          {/* Dialog */}
          <EmployeesDialog
            openDialog={page.openDialog}
            onCloseDialog={dialogHandlers.handleCloseDialog}
            selectedRow={page.selectedRow}
            onSubmit={saveHandler}
            onDeleteById={deleteHandler}
            actionDialog={page.actionDialog}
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

export default Employees;
