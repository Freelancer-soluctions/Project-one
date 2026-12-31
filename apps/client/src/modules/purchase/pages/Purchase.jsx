import { useTranslation } from 'react-i18next';

import { BackDashBoard } from '@/components/backDash/BackDashBoard';
import AlertDialogComponent from '@/components/alertDialog/AlertDialog';
import { Spinner } from '@/components/loader/Spinner';

import { PurchaseFiltersForm } from '../components/PurchaseFiltersForm';
import { PurchaseDatatable } from '../components/PurchaseDatatable';
import { PurchaseDialog } from '../components/PurchaseDialog';
import { usePurchasePage } from '../hooks/usePurchasePage';
import {
  makeAddDetailHandler,
  makeDeleteHandler,
  makeDialogHandlers,
  makeEditDetailHandler,
  makeFilterHandlers,
  makeRemoveDetailHandler,
  makeSaveHandler,
  makeStatusHandlers,
} from '../utils/purchaseHandlers';

/** Static page layout for the purchases module. */
const buildPurchaseLayout = ({
  t,
  page,
  filterHandlers,
  dialogHandlers,
  saveHandler,
  deleteHandler,
  detailHandlers,
}) => (
  <>
    <BackDashBoard link={'/home'} moduleName={t('purchases')} />
    <div className="relative">
      {page.isLoadingPage && <Spinner />}

      <div className="grid grid-cols-2 grid-rows-4 gap-4 md:grid-cols-5">
        <div className="col-span-2 row-span-1 md:col-span-5">
          <PurchaseFiltersForm
            onSubmit={filterHandlers.handleSubmitFilters}
            onAddDialog={dialogHandlers.handleAddDialog}
            providers={page.dataProviders.data}
          />
        </div>
        <div className="flex flex-wrap w-full col-span-2 row-span-3 row-start-2 md:col-span-5">
          <PurchaseDatatable
            dataPurchases={page.dataPurchases}
            onEditDialog={dialogHandlers.handleEditDialog}
            pagination={page.pagination}
            onPaginationChange={page.setPagination}
          />
        </div>
        <PurchaseDialog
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
          providers={page.dataProviders.data}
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

const Purchase = () => {
  const { t } = useTranslation();
  const page = usePurchasePage();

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
      updatePurchaseStatus: page.updatePurchaseStatus,
      updatePurchaseById: page.updatePurchaseById,
      setAlertProps: page.setAlertProps,
      setOpenAlertDialog: page.setOpenAlertDialog,
      setOpenDialog: page.setOpenDialog,
    }),
  };
  const saveHandler = makeSaveHandler({
    t,
    updatePurchaseById: page.updatePurchaseById,
    createPurchase: page.createPurchase,
    setAlertProps: page.setAlertProps,
    setOpenAlertDialog: page.setOpenAlertDialog,
    setOpenDialog: page.setOpenDialog,
  });
  const deleteHandler = makeDeleteHandler({
    t,
    deletePurchaseById: page.deletePurchaseById,
    setAlertProps: page.setAlertProps,
    setOpenAlertDialog: page.setOpenAlertDialog,
    setOpenDialog: page.setOpenDialog,
  });
  const detailHandlers = {
    handleEditDetail: makeEditDetailHandler({ setDetails: page.setDetails }),
    handleAddDetail: makeAddDetailHandler({ setDetails: page.setDetails }),
    handleRemoveDetail: makeRemoveDetailHandler({
      t,
      deletePurchaseDetailById: page.deletePurchaseDetailById,
      setDetails: page.setDetails,
      setAlertProps: page.setAlertProps,
      setOpenAlertDialog: page.setOpenAlertDialog,
      navigate: page.navigate,
    }),
  };

  return buildPurchaseLayout({
    t,
    page,
    filterHandlers,
    dialogHandlers,
    saveHandler,
    deleteHandler,
    detailHandlers,
  });
};

export default Purchase;
