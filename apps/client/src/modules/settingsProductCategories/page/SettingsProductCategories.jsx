import { Spinner } from '@/components/loader/Spinner';

import { SettingsProductCategoriesFiltersForm } from '../components/SettingsProductCategoriesFiltersForm';
import { SettingsProductCategoriesDatatable } from '../components/SettingsProductCategoriesDatatable';
import { SettingsProductsCategoryForm } from '../components/SettingsProductsCategoryForm';
import { useSettingsProductCategoriesPage } from '../hooks/useSettingsProductCategoriesPage';
import {
  makeFilterHandlers,
  makeFormHandlers,
} from '../utils/settingsProductCategoriesHandlers';

export const SettingsProductCategories = () => {
  const page = useSettingsProductCategoriesPage();
  const filterHandlers = makeFilterHandlers({
    setPagination: page.setPagination,
    setFilters: page.setFilters,
  });
  const formHandlers = makeFormHandlers({
    setShowForm: page.setShowForm,
    setSelectedRow: page.setSelectedRow,
  });

  return (
    <>
      {page.showForm ? (
        <SettingsProductsCategoryForm
          onClose={formHandlers.handleCloseForm}
          selectedRow={page.selectedRow}
        />
      ) : (
        <div className="relative p-4">
          {(page.isLoadingCategories || page.isFetchingCategories) && (
            <Spinner />
          )}

          <div className="grid grid-cols-2 grid-rows-4 gap-4 md:grid-cols-5">
            <div className="col-span-2 row-span-1 md:col-span-5">
              <SettingsProductCategoriesFiltersForm
                onSubmit={filterHandlers.handleSubmitFilters}
                onAdd={formHandlers.handleCategory}
              />
            </div>
            <div className="flex flex-wrap w-full col-span-2 row-span-3 row-start-2 md:col-span-5">
              <SettingsProductCategoriesDatatable
                dataCategories={page.dataCategories}
                onEdit={formHandlers.handleCategory}
                pagination={page.pagination}
                onPaginationChange={page.setPagination}
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
};
