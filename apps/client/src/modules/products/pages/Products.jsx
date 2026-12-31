import { useTranslation } from 'react-i18next';

import { Spinner } from '@/components/loader/Spinner';
import { BackDashBoard } from '@/components/backDash/BackDashBoard';

import { ProductsFiltersForm } from '../components/ProductsFiltersForm';
import { ProductsDatatable } from '../components/ProductsDatatable';
import { useProductsPage } from '../hooks/useProductsPage';
import {
  makeFilterHandlers,
  makeNavigationHandlers,
} from '../utils/productsHandlers';

const Products = () => {
  const { t } = useTranslation();
  const page = useProductsPage();
  const filterHandlers = makeFilterHandlers({
    setPagination: page.setPagination,
    setFilters: page.setFilters,
  });
  const navigationHandlers = makeNavigationHandlers(page.navigate);

  return (
    <>
      <BackDashBoard link={'/home'} moduleName={t('products')} />
      <div className="relative">
        {(page.isLoadingAny || page.isFetchingAny) && <Spinner />}

        <div className="grid grid-cols-2 grid-rows-4 gap-4 md:grid-cols-5">
          <div className="col-span-2 row-span-1 md:col-span-5">
            <ProductsFiltersForm
              onSubmit={filterHandlers.handleSubmitFilters}
              onOpenProductsForms={navigationHandlers.handleProductsForms}
              datastatus={page.datastatus}
              dataCategory={page.dataCategory}
              dataProviders={page.dataProviders}
            />
          </div>
          <div className="flex flex-wrap w-full col-span-2 row-span-3 row-start-2 md:col-span-5">
            <ProductsDatatable
              dataProducts={
                page.dataProducts?.data ?? { dataList: [], total: 0 }
              }
              onOpenProductsForms={navigationHandlers.handleProductsForms}
              pagination={page.pagination}
              onPaginationChange={page.setPagination}
            />
          </div>
        </div>
      </div>
    </>
  );
};
export default Products;
