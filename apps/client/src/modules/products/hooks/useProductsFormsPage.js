import { useState, useEffect, useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router';

import {
  useLazyGetAllProductAttributesQuery,
  useCreateProductMutation,
  useUpdateProductByIdMutation,
  useDeleteProductByIdMutation,
  useDeleteProductAttributeByIdMutation,
  useSaveProductAttributesMutation,
} from '@/api/productsAPI';
import { useLoadingState } from '@/hooks/useLoadingState';

import { useProductsFilterData } from './useProductsFilterData';

/**
 * Page state: catalogs, mutations, attributes list and alert state.
 * The selected row comes from the router location state.
 */
export function useProductsFormsPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [openAlertDialog, setOpenAlertDialog] = useState(false);
  const [alertProps, setAlertProps] = useState({});
  const [attributes, setAttributes] = useState([]);

  const selectedRow = useMemo(() => {
    return location.state?.row ?? null;
  }, [location.state?.row]);

  const {
    datastatus,
    dataCategory,
    dataProviders,
    isLoadingFilters,
    isFetchingFilters,
  } = useProductsFilterData();

  const [saveProduct, { isLoading: isLoadingPost }] =
    useCreateProductMutation();
  const [updateProductById, { isLoading: isLoadingPut }] =
    useUpdateProductByIdMutation();
  const [deleteProductById, { isLoading: isLoadingDelete }] =
    useDeleteProductByIdMutation();

  const [
    getProductAttributes,
    { isLoading: isLoadingAttributes, isFetching: isFetchingAttributes },
  ] = useLazyGetAllProductAttributesQuery();
  const [deleteProductAttributeById, { isLoading: isLoadingDeleteAttribute }] =
    useDeleteProductAttributeByIdMutation();

  const [saveProductAttributes, { isLoading: isLoadingSaveAttributes }] =
    useSaveProductAttributesMutation();

  const { isLoading: isLoadingQueries, isFetching: isFetchingQueries } =
    useLoadingState([
      { isLoading: isLoadingFilters, isFetching: isFetchingFilters },
      { isLoading: isLoadingAttributes, isFetching: isFetchingAttributes },
    ]);

  const isLoadingMutations =
    isLoadingPost ||
    isLoadingPut ||
    isLoadingDelete ||
    isLoadingDeleteAttribute ||
    isLoadingSaveAttributes;

  useEffect(() => {
    if (selectedRow?.id) {
      getProductAttributes(selectedRow.id)
        .unwrap()
        .then((result) => {
          const items = result?.data ?? [];
          if (items.length > 0) {
            setAttributes(items);
          }
        })
        .catch(() => {});
    }
  }, [selectedRow, getProductAttributes]);

  return {
    navigate,
    selectedRow,
    openAlertDialog,
    setOpenAlertDialog,
    alertProps,
    setAlertProps,
    attributes,
    setAttributes,
    datastatus,
    dataCategory,
    dataProviders,
    isLoadingQueries,
    isFetchingQueries,
    isLoadingMutations,
    saveProduct,
    updateProductById,
    deleteProductById,
    deleteProductAttributeById,
    saveProductAttributes,
  };
}
