/** Filter setter that also resets pagination to the first page. */
export const makeFilterHandlers = ({ setPagination, setFilters }) => ({
  handleSubmitFilters: (newFilters) => {
    setPagination((prev) => ({
      ...prev,
      pageIndex: 0,
    }));

    setFilters(newFilters);
  },
});

/** Opens the category form with the selected row. */
export const makeFormHandlers = ({ setShowForm, setSelectedRow }) => ({
  handleCategory: (row) => {
    setShowForm(true);
    setSelectedRow(row);
  },
  handleCloseForm: () => {
    setShowForm(false);
    setSelectedRow(null);
  },
});
