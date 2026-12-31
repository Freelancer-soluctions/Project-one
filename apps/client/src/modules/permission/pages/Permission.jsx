import { useTranslation } from 'react-i18next';

import { BackDashBoard } from '@/components/backDash/BackDashBoard';
import AlertDialogComponent from '@/components/alertDialog/AlertDialog';
import { Spinner } from '@/components/loader/Spinner';

import { PermissionFiltersForm } from '../components/PermissionFiltersForm';
import { PermissionDatatable } from '../components/PermissionDatatable';
import { PermissionDialog } from '../components/PermissionDialog';
import { usePermissionPage } from '../hooks/usePermissionPage';
import {
  makeDeleteHandler,
  makeDialogHandlers,
  makeFilterHandlers,
  makeSaveHandler,
} from '../utils/permissionHandlers';

/** Static page layout for the permission module. */
const buildPermissionLayout = ({
  t,
  page,
  filterHandlers,
  dialogHandlers,
  saveHandler,
  deleteHandler,
}) => (
  <>
    <BackDashBoard link={'/home'} moduleName={t('permission')} />{' '}
    <div className="relative">
      {page.isLoadingPage && <Spinner />}

      <div className="grid grid-cols-2 grid-rows-4 gap-4 md:grid-cols-5">
        <div className="col-span-2 row-span-1 md:col-span-5">
          <PermissionFiltersForm
            onSubmit={filterHandlers.handleSubmitFilters}
            onAddDialog={dialogHandlers.handleAddDialog}
            dataEmployees={page.dataEmployees.data}
          />
        </div>
        <div className="flex flex-wrap w-full col-span-2 row-span-3 row-start-2 md:col-span-5">
          <PermissionDatatable
            dataPermissions={page.dataPermissions}
            onEditDialog={dialogHandlers.handleEditDialog}
            pagination={page.pagination}
            onPaginationChange={page.setPagination}
          />
        </div>
        <PermissionDialog
          openDialog={page.openDialog}
          onCloseDialog={dialogHandlers.handleCloseDialog}
          selectedRow={page.selectedRow}
          onSubmit={saveHandler}
          onDeleteById={deleteHandler}
          actionDialog={page.actionDialog}
          canApprove={Boolean(page.approvalAccess?.data?.canApprovePermission)}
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

const Permission = () => {
  const { t } = useTranslation();
  const page = usePermissionPage();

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
    updatePermissionById: page.updatePermissionById,
    createPermission: page.createPermission,
    setAlertProps: page.setAlertProps,
    setOpenAlertDialog: page.setOpenAlertDialog,
    setOpenDialog: page.setOpenDialog,
  });
  const deleteHandler = makeDeleteHandler({
    t,
    deletePermissionById: page.deletePermissionById,
    setAlertProps: page.setAlertProps,
    setOpenAlertDialog: page.setOpenAlertDialog,
    setOpenDialog: page.setOpenDialog,
  });

  return buildPermissionLayout({
    t,
    page,
    filterHandlers,
    dialogHandlers,
    saveHandler,
    deleteHandler,
  });
};

export default Permission;
