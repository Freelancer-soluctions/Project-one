import { useTranslation } from 'react-i18next';

import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { BackDashBoard } from '@/components/backDash/BackDashBoard';
import AlertDialogComponent from '@/components/alertDialog/AlertDialog';
import { Spinner } from '@/components/loader/Spinner';

import { UsersBasicInfo } from '../components/UsersBasicInfo';
import { useUsersFormPage } from '../hooks/useUsersFormPage';
import { makeDeleteHandler, makeSaveHandler } from '../utils/usersHandlers';

/** Static page layout for the user edit form. */
const buildUsersFormLayout = ({ t, page, saveHandler, deleteHandler }) => (
  <>
    <BackDashBoard link={'/home/users'} moduleName={t('edit_users')} />
    <div className="relative">
      {page.isLoadingPage && <Spinner />}

      <div className="container flex flex-col min-h-screen">
        <main className="container flex-1 py-6">
          <Tabs defaultValue="info" className="mb-6">
            <TabsList className="grid w-full grid-cols-1">
              <TabsTrigger value="info">{t('basic_information')}</TabsTrigger>
            </TabsList>

            <TabsContent value="info" className="mt-4">
              <UsersBasicInfo
                onSubmit={saveHandler}
                onDelete={deleteHandler}
                dataStatus={page.dataUsersStatus?.data}
                dataPermits={page.dataUserPermits?.data}
                dataRol={page.dataUsersRol?.data}
                selectedRow={page.selectedRow}
              />
            </TabsContent>
          </Tabs>
          <AlertDialogComponent
            openAlertDialog={page.openAlertDialog}
            setOpenAlertDialog={page.setOpenAlertDialog}
            alertProps={page.alertProps}
          />
        </main>
      </div>
    </div>
  </>
);

function UsersForms() {
  const { t } = useTranslation();
  const page = useUsersFormPage();

  const saveHandler = makeSaveHandler({
    t,
    updateUserById: page.updateUserById,
    selectedRow: page.selectedRow,
    setAlertProps: page.setAlertProps,
    setOpenAlertDialog: page.setOpenAlertDialog,
    navigate: page.navigate,
  });
  const deleteHandler = makeDeleteHandler({
    t,
    deleteUserById: page.deleteUserById,
    setAlertProps: page.setAlertProps,
    setOpenAlertDialog: page.setOpenAlertDialog,
  });

  return buildUsersFormLayout({ t, page, saveHandler, deleteHandler });
}
export default UsersForms;
