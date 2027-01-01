import { useTranslation } from 'react-i18next';

import { BackDashBoard } from '@/components/backDash/BackDashBoard';
import AlertDialogComponent from '@/components/alertDialog/AlertDialog';
import { Spinner } from '@/components/loader/Spinner';

import { ClientsFiltersForm } from '../components/ClientsFiltersForm';
import { ClientsDatatable } from '../components/ClientsDatatable';
import { ClientsDialog } from '../components/ClientsDialog';
import { useClientsPage } from '../hooks/useClientsPage';
import {
  makeDeleteHandler,
  makeDialogHandlers,
  makeFilterHandlers,
  makeSaveHandler,
} from '../utils/clientsHandlers';

const Clients = () => {
  const { t } = useTranslation();
  const page = useClientsPage();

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
    updateClientById: page.updateClientById,
    createClient: page.createClient,
    setAlertProps: page.setAlertProps,
    setOpenAlertDialog: page.setOpenAlertDialog,
    setOpenDialog: page.setOpenDialog,
  });
  const deleteHandler = makeDeleteHandler({
    t,
    deleteClientById: page.deleteClientById,
    setAlertProps: page.setAlertProps,
    setOpenAlertDialog: page.setOpenAlertDialog,
    setOpenDialog: page.setOpenDialog,
  });

  return (
    <>
      <BackDashBoard link={'/home'} moduleName={t('clients')} />
      <div className="relative">
        {/* Show spinner when loading or fetching */}
        {page.isLoadingPage && <Spinner />}

        <div className="grid grid-cols-2 grid-rows-4 gap-4 md:grid-cols-5">
          {/* filters */}
          <div className="col-span-2 row-span-1 md:col-span-5">
            <ClientsFiltersForm
              onSubmit={filterHandlers.handleSubmitFilters}
              onAddDialog={dialogHandlers.handleAddDialog}
            />
          </div>
          {/* Datatable */}
          <div className="flex flex-wrap w-full col-span-2 row-span-3 row-start-2 md:col-span-5">
            <ClientsDatatable
              dataClients={page.dataClients}
              onEditDialog={dialogHandlers.handleEditDialog}
              pagination={page.pagination}
              onPaginationChange={page.setPagination}
            />
          </div>
          {/* Dialog */}
          <ClientsDialog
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

export default Clients;
