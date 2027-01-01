import { useTranslation } from 'react-i18next';

import { BackDashBoard } from '@/components/backDash/BackDashBoard';
import { Spinner } from '@/components/loader/Spinner';

import { UsersFiltersForm } from '../components/UsersFiltersForm';
import { UsersDatatable } from '../components/UsersDatatable';
import { useUsersPage } from '../hooks/useUsersPage';
import {
  makeFilterHandlers,
  makeNavigationHandlers,
} from '../utils/usersHandlers';

const Users = () => {
  const { t } = useTranslation();
  const page = useUsersPage();
  const filterHandlers = makeFilterHandlers({
    setPagination: page.setPagination,
    setFilters: page.setFilters,
  });
  const navigationHandlers = makeNavigationHandlers(page.navigate);

  return (
    <>
      <BackDashBoard link={'/home'} moduleName={t('users')} />
      <div className="relative">
        {page.isLoadingPage && <Spinner />}

        <div className="grid grid-cols-2 grid-rows-4 gap-4 md:grid-cols-5">
          <div className="col-span-2 row-span-1 md:col-span-5">
            <UsersFiltersForm
              onSubmit={filterHandlers.handleSubmitFilters}
              dataStatus={page.dataUsersStatus}
              dataRol={page.dataUsersRol}
            />
          </div>
          <div className="flex flex-wrap w-full col-span-2 row-span-3 row-start-2 md:col-span-5">
            <UsersDatatable
              dataUsers={page.dataUsers}
              onOpenUsersForms={navigationHandlers.handleUsersForms}
              pagination={page.pagination}
              onPaginationChange={page.setPagination}
            />
          </div>
        </div>
      </div>
    </>
  );
};

export default Users;
