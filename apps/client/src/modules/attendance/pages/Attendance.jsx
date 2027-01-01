import { useTranslation } from 'react-i18next';

import { BackDashBoard } from '@/components/backDash/BackDashBoard';
import AlertDialogComponent from '@/components/alertDialog/AlertDialog';
import { Spinner } from '@/components/loader/Spinner';

import { AttendanceFiltersForm } from '../components/AttendanceFiltersForm';
import { AttendanceDatatable } from '../components/AttendanceDatatable';
import { AttendanceDialog } from '../components/AttendanceDialog';
import { useAttendancePage } from '../hooks/useAttendancePage';
import {
  makeDeleteHandler,
  makeDialogHandlers,
  makeFilterHandlers,
  makeSaveHandler,
} from '../utils/attendanceHandlers';

const Attendance = () => {
  const { t } = useTranslation();
  const page = useAttendancePage();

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
    updateAttendanceById: page.updateAttendanceById,
    createAttendance: page.createAttendance,
    setAlertProps: page.setAlertProps,
    setOpenAlertDialog: page.setOpenAlertDialog,
    setOpenDialog: page.setOpenDialog,
  });
  const deleteHandler = makeDeleteHandler({
    t,
    deleteAttendanceById: page.deleteAttendanceById,
    setAlertProps: page.setAlertProps,
    setOpenAlertDialog: page.setOpenAlertDialog,
    setOpenDialog: page.setOpenDialog,
  });

  return (
    <>
      <BackDashBoard link={'/home'} moduleName={t('attendance')} />
      <div className="relative">
        {/* Show spinner when loading or fetching */}
        {page.isLoadingPage && <Spinner />}

        <div className="grid grid-cols-2 grid-rows-4 gap-4 md:grid-cols-5">
          <div className="col-span-2 row-span-1 md:col-span-5">
            {/* Span full width */}
            <AttendanceFiltersForm
              onSubmit={filterHandlers.handleSubmitFilters}
              onAddDialog={dialogHandlers.handleAddDialog}
              dataEmployees={page.dataEmployees}
            />
          </div>
          {/* Datatable */}
          <div className="flex flex-wrap w-full col-span-2 row-span-3 row-start-2 md:col-span-5">
            <AttendanceDatatable
              dataAttendance={page.dataAttendance}
              onEditDialog={dialogHandlers.handleEditDialog}
              pagination={page.pagination}
              onPaginationChange={page.setPagination}
            />
          </div>
          {/* Dialog */}
          <AttendanceDialog
            openDialog={page.openDialog}
            onCloseDialog={dialogHandlers.handleCloseDialog}
            selectedRow={page.selectedRow}
            onSubmit={saveHandler}
            onDeleteById={deleteHandler}
            actionDialog={page.actionDialog}
            dataEmployees={page.dataEmployees}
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

export default Attendance;
