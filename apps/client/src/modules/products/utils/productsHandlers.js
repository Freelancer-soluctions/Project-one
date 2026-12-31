/** Filter submit handler: resets pagination and applies new filters. */
export const makeFilterHandlers = ({ setPagination, setFilters }) => ({
  handleSubmitFilters: (newFilters) => {
    setPagination((prev) => ({
      ...prev,
      pageIndex: 0,
    }));

    setFilters(newFilters);
  },
});

/** Navigation handler to the product create/edit form. */
export const makeNavigationHandlers = (navigate) => ({
  handleProductsForms: (row) => {
    navigate('/home/productsForms', { state: { row } });
  },
});
