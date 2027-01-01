import {
  buildDeletedAlertProps,
  buildDeleteConfirmAlertProps,
  buildSavedAlertProps,
  buildSuccessAlertProps,
} from './productsAlertProps';

/** Maps form data to the product payload (catalog objects → ids). */
export const toProductPayload = (data) => ({
  cost: data.cost,
  name: data.name,
  price: data.price,
  sku: data.sku,
  description: data.description,
  barCode: data.barcode,
  minOrderQuantity: data.minOrderQuantity,
  leadTimeDays: data.leadTimeDays,
  taxRate: data.taxRate,
  productCategoryId: data.category?.id,
  productStatusId: data.status?.id,
  productProviderId: data.provider?.id,
});

/** Save handler: create or update the product, then navigate back. */
export const makeSaveHandler =
  ({
    t,
    updateProductById,
    saveProduct,
    setAlertProps,
    setOpenAlertDialog,
    navigate,
  }) =>
  async (data) => {
    if (!data) return;

    if (data.id) {
      await updateProductById({
        id: data.id,
        data: toProductPayload(data),
      }).unwrap();
    } else {
      await saveProduct(toProductPayload(data)).unwrap();
    }

    setOpenAlertDialog(true);
    setAlertProps(buildSuccessAlertProps({ t, isEdit: !!data.id, navigate }));
  };

/** Delete-confirmation handler for a product. */
export const makeDeleteProductHandler =
  ({ t, deleteProductById, setAlertProps, setOpenAlertDialog, navigate }) =>
  async (id) => {
    if (!id) return;
    try {
      setAlertProps(
        buildDeleteConfirmAlertProps({
          t,
          onDelete: async () => {
            try {
              await deleteProductById(id).unwrap();

              setAlertProps(buildDeletedAlertProps({ t, navigate }));
              setOpenAlertDialog(true);
            } catch (err) {
              console.error('Error deleting:', err);
            }
          },
        })
      );
      setOpenAlertDialog(true);
    } catch (err) {
      console.error('Error deleting:', err);
    }
  };

/** Add a new empty attribute row. */
export const makeAddAttributeHandler =
  ({ setAttributes, selectedRow }) =>
  () => {
    setAttributes((prev) => [
      ...prev,
      {
        createdOn: new Date(),
        name: '',
        description: '',
        save: true,
        productId: selectedRow?.id,
      },
    ]);
  };

/** Removes the attribute at `index` from state. */
export const updateAttributes = (setAttributes) => (index) => {
  setAttributes((prev) => {
    const newAttributes = [...prev];
    if (index !== -1) {
      newAttributes.splice(index, 1);
    }
    return newAttributes;
  });
};

/** Delete-confirmation handler for a product attribute. */
export const makeRemoveAttributeHandler =
  ({
    t,
    deleteProductAttributeById,
    setAttributes,
    setAlertProps,
    setOpenAlertDialog,
    navigate,
  }) =>
  async (index, item) => {
    if (item.id) {
      setAlertProps(
        buildDeleteConfirmAlertProps({
          t,
          onDelete: async () => {
            try {
              await deleteProductAttributeById(item.id).unwrap();
              updateAttributes(setAttributes)(index);
              setAlertProps(buildDeletedAlertProps({ t, navigate }));
              setOpenAlertDialog(true);
            } catch (err) {
              console.error('Error deleting:', err);
            }
          },
        })
      );
      setOpenAlertDialog(true);
    } else {
      updateAttributes(setAttributes)(index);
    }
  };

/** Mirrors attribute edits into state (marks the row dirty). */
export const makeEditAttributeHandler =
  ({ setAttributes }) =>
  (index, field, value) => {
    setAttributes((prev) =>
      prev.map((attr, i) =>
        i === index ? { ...attr, [field]: value, save: true } : attr
      )
    );
  };

/** Save handler for the attributes list (only dirty rows). */
export const makeSaveAttributesHandler =
  ({ t, saveProductAttributes, setAlertProps, setOpenAlertDialog, navigate }) =>
  async (data) => {
    const attributesToSend = data
      .filter((attr) => attr.save)
      .map(({ ...rest }) => rest);

    if (attributesToSend.length > 0) {
      await saveProductAttributes(attributesToSend).unwrap();

      setOpenAlertDialog(true);
      setAlertProps(buildSavedAlertProps({ t, navigate }));
    }
  };
