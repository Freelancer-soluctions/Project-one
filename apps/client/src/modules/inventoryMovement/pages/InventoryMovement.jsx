import { useTranslation } from 'react-i18next';

import { BackDashBoard } from '@/components/backDash/BackDashBoard';
import AlertDialogComponent from '@/components/alertDialog/AlertDialog';
import { Spinner } from '@/components/loader/Spinner';

import { InventoryMovementFiltersForm } from '../components/InventoryMovementFiltersForm';
import { InventoryMovementDatatable } from '../components/InventoryMovementDatatable';
import { InventoryMovementDialog } from '../components/InventoryMovementDialog';
import { useInventoryMovementPage } from '../hooks/useInventoryMovementPage';
import {
  makeDeleteHandler,
  makeDialogHandlers,
  makeFilterHandlers,
  makeSaveHandler,
} from '../utils/inventoryMovementHandlers';

const InventoryMovement = () => {
  const { t } = useTranslation();
  const page = useInventoryMovementPage();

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
    updateInventoryMovementById: page.updateInventoryMovementById,
    createInventoryMovement: page.createInventoryMovement,
    setAlertProps: page.setAlertProps,
    setOpenAlertDialog: page.setOpenAlertDialog,
    setOpenDialog: page.setOpenDialog,
  });
  const deleteHandler = makeDeleteHandler({
    t,
    deleteInventoryMovementById: page.deleteInventoryMovementById,
    setAlertProps: page.setAlertProps,
    setOpenAlertDialog: page.setOpenAlertDialog,
    setOpenDialog: page.setOpenDialog,
  });

  return (
    <>
      <BackDashBoard link={'/home'} moduleName={t('inventory_movements')} />
      <div className="relative">
        {/* Show spinner when loading or fetching */}
        {page.isLoadingPage && <Spinner />}

        <div className="grid grid-cols-2 grid-rows-4 gap-4 md:grid-cols-5">
          {/* filters */}
          <div className="col-span-2 row-span-1 md:col-span-5">
            <InventoryMovementFiltersForm
              onSubmit={filterHandlers.handleSubmitFilters}
              onAddDialog={dialogHandlers.handleAddDialog}
              products={page.dataProducts.data}
              warehouses={page.dataWarehouses.data}
            />
          </div>
          {/* Datatable */}
          <div className="flex flex-wrap w-full col-span-2 row-span-3 row-start-2 md:col-span-5">
            <InventoryMovementDatatable
              dataInventoryMovements={page.dataInventoryMovements}
              onEditDialog={dialogHandlers.handleEditDialog}
              pagination={page.pagination}
              onPaginationChange={page.setPagination}
            />
          </div>
          {/* Dialog */}
          <InventoryMovementDialog
            openDialog={page.openDialog}
            onCloseDialog={dialogHandlers.handleCloseDialog}
            selectedRow={page.selectedRow}
            onSubmit={saveHandler}
            onDeleteById={deleteHandler}
            actionDialog={page.actionDialog}
            products={page.dataProducts.data}
            warehouses={page.dataWarehouses.data}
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

export default InventoryMovement;
