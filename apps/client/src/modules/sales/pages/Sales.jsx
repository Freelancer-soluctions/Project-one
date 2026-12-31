import { useTranslation } from 'react-i18next';

import { BackDashBoard } from '@/components/backDash/BackDashBoard';
import AlertDialogComponent from '@/components/alertDialog/AlertDialog';
import { Spinner } from '@/components/loader/Spinner';

import { SalesFiltersForm } from '../components/SalesFiltersForm';
import { SalesDatatable } from '../components/SalesDatatable';
import { SalesDialog } from '../components/SalesDialog';
import { useSalesPage } from '../hooks/useSalesPage';
import {
  makeAddDetailHandler,
  makeDeleteHandler,
  makeDialogHandlers,
  makeEditDetailHandler,
  makeFilterHandlers,
  makeRemoveDetailHandler,
  makeSaveHandler,
  makeStatusHandlers,
} from '../utils/salesHandlers';

/** Static page layout for the sales module. */
const buildSalesLayout = ({
  t,
  page,
  filterHandlers,
  dialogHandlers,
  saveHandler,
  deleteHandler,
  detailHandlers,
}) => (
  <>
    <BackDashBoard link={'/home'} moduleName={t('sales')} />
    <div className="relative">
      {page.isLoadingPage && <Spinner />}

      <div className="grid grid-cols-2 grid-rows-4 gap-4 md:grid-cols-5">
        <div className="col-span-2 row-span-1 md:col-span-5">
          <SalesFiltersForm
            onSubmit={filterHandlers.handleSubmitFilters}
            onAddDialog={dialogHandlers.handleAddDialog}
            clients={page.dataClients.data}
          />
        </div>
        <div className="flex flex-wrap w-full col-span-2 row-span-3 row-start-2 md:col-span-5">
          <SalesDatatable
            dataSales={page.dataSales}
            onEditDialog={dialogHandlers.handleEditDialog}
            pagination={page.pagination}
            onPaginationChange={page.setPagination}
          />
        </div>
        <SalesDialog
          openDialog={page.openDialog}
          onCloseDialog={dialogHandlers.handleCloseDialog}
          selectedRow={page.selectedRow}
          onSubmit={saveHandler}
          onDeleteById={deleteHandler}
          onTransitionStatus={dialogHandlers.handleTransitionStatus}
          onSavePayment={dialogHandlers.handleSavePayment}
          isSavingStatus={page.isSavingStatus}
          actionDialog={page.actionDialog}
          onEditDetail={detailHandlers.handleEditDetail}
          onAddDetail={detailHandlers.handleAddDetail}
          onRemoveDetail={detailHandlers.handleRemoveDetail}
          products={page.dataProducts.data}
          details={page.details}
          clients={page.dataClients.data}
          setDetails={page.setDetails}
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

const Sales = () => {
  const { t } = useTranslation();
  const page = useSalesPage();

  const filterHandlers = makeFilterHandlers({
    setPagination: page.setPagination,
    setFilters: page.setFilters,
  });
  const dialogHandlers = {
    ...makeDialogHandlers({
      t,
      setOpenDialog: page.setOpenDialog,
      setActionDialog: page.setActionDialog,
      setSelectedRow: page.setSelectedRow,
      setDetails: page.setDetails,
    }),
    ...makeStatusHandlers({
      t,
      updateSaleStatus: page.updateSaleStatus,
      updateSaleById: page.updateSaleById,
      setAlertProps: page.setAlertProps,
      setOpenAlertDialog: page.setOpenAlertDialog,
      setOpenDialog: page.setOpenDialog,
    }),
  };
  const saveHandler = makeSaveHandler({
    t,
    updateSaleById: page.updateSaleById,
    createSale: page.createSale,
    setAlertProps: page.setAlertProps,
    setOpenAlertDialog: page.setOpenAlertDialog,
    setOpenDialog: page.setOpenDialog,
  });
  const deleteHandler = makeDeleteHandler({
    t,
    deleteSaleById: page.deleteSaleById,
    setAlertProps: page.setAlertProps,
    setOpenAlertDialog: page.setOpenAlertDialog,
    setOpenDialog: page.setOpenDialog,
  });
  const detailHandlers = {
    handleEditDetail: makeEditDetailHandler({ setDetails: page.setDetails }),
    handleAddDetail: makeAddDetailHandler({ setDetails: page.setDetails }),
    handleRemoveDetail: makeRemoveDetailHandler({
      t,
      deleteSaleDetailById: page.deleteSaleDetailById,
      setDetails: page.setDetails,
      setAlertProps: page.setAlertProps,
      setOpenAlertDialog: page.setOpenAlertDialog,
      navigate: page.navigate,
    }),
  };

  return buildSalesLayout({
    t,
    page,
    filterHandlers,
    dialogHandlers,
    saveHandler,
    deleteHandler,
    detailHandlers,
  });
};

export default Sales;
