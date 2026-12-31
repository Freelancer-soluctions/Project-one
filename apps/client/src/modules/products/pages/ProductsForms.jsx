import { useTranslation } from 'react-i18next';

import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { BackDashBoard } from '@/components/backDash/BackDashBoard';
import AlertDialogComponent from '@/components/alertDialog/AlertDialog';
import { Spinner } from '@/components/loader/Spinner';

import { ProductBasicInfo } from '../components/ProductBasicInfo';
import { ProductAttributes } from '../components/ProductAttributes';
import { useProductsFormsPage } from '../hooks/useProductsFormsPage';
import {
  makeAddAttributeHandler,
  makeDeleteProductHandler,
  makeEditAttributeHandler,
  makeRemoveAttributeHandler,
  makeSaveAttributesHandler,
  makeSaveHandler,
} from '../utils/productsFormsHandlers';

/** Static page layout for the product edit/create form. */
const buildProductsFormsLayout = ({ t, page, handlers }) => (
  <>
    <BackDashBoard
      link={'/home/products'}
      moduleName={page.selectedRow?.id ? t('edit_product') : t('new_product')}
    />
    <div className="relative">
      {(page.isLoadingQueries ||
        page.isFetchingQueries ||
        page.isLoadingMutations) && <Spinner />}

      <div className="container flex flex-col min-h-screen">
        <main className="container flex-1 py-6">
          <Tabs defaultValue="info" className="mb-6">
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="info">{t('basic_information')}</TabsTrigger>
              <TabsTrigger value="attributes">{t('attributes')}</TabsTrigger>
            </TabsList>

            <TabsContent value="info" className="mt-4">
              <ProductBasicInfo
                onSubmitCreateEdit={handlers.saveHandler}
                onDelete={handlers.deleteProductHandler}
                dataCategory={page.dataCategory}
                dataProviders={page.dataProviders}
                datastatus={page.datastatus}
                selectedRow={page.selectedRow}
              />
            </TabsContent>

            <TabsContent value="attributes" className="mt-4">
              <ProductAttributes
                onRemoveAttribute={handlers.removeAttributeHandler}
                onAddAttribute={handlers.addAttributeHandler}
                onEditAttribute={handlers.editAttributeHandler}
                attributes={page.attributes}
                onSubmitFormAttributes={handlers.saveAttributesHandler}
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

function ProductsForms() {
  const { t } = useTranslation();
  const page = useProductsFormsPage();

  const handlers = {
    saveHandler: makeSaveHandler({
      t,
      updateProductById: page.updateProductById,
      saveProduct: page.saveProduct,
      setAlertProps: page.setAlertProps,
      setOpenAlertDialog: page.setOpenAlertDialog,
      navigate: page.navigate,
    }),
    deleteProductHandler: makeDeleteProductHandler({
      t,
      deleteProductById: page.deleteProductById,
      setAlertProps: page.setAlertProps,
      setOpenAlertDialog: page.setOpenAlertDialog,
      navigate: page.navigate,
    }),
    addAttributeHandler: makeAddAttributeHandler({
      setAttributes: page.setAttributes,
      selectedRow: page.selectedRow,
    }),
    removeAttributeHandler: makeRemoveAttributeHandler({
      t,
      deleteProductAttributeById: page.deleteProductAttributeById,
      setAttributes: page.setAttributes,
      setAlertProps: page.setAlertProps,
      setOpenAlertDialog: page.setOpenAlertDialog,
      navigate: page.navigate,
    }),
    editAttributeHandler: makeEditAttributeHandler({
      setAttributes: page.setAttributes,
    }),
    saveAttributesHandler: makeSaveAttributesHandler({
      t,
      saveProductAttributes: page.saveProductAttributes,
      setAlertProps: page.setAlertProps,
      setOpenAlertDialog: page.setOpenAlertDialog,
      navigate: page.navigate,
    }),
  };

  return buildProductsFormsLayout({ t, page, handlers });
}
export default ProductsForms;
