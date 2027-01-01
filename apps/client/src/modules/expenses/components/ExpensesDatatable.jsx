import { useTranslation } from 'react-i18next';
import { format } from 'date-fns';
import PropTypes from 'prop-types';

import { DataTable } from '@/components/dataTable/dataTable';
import { paymentMethodLabelKey } from '@/utils/salePurchaseStatus';

// eslint-disable-next-line max-lines-per-function
export const ExpensesDatatable = ({
  dataExpenses,
  onEditDialog,
  pagination,
  onPaginationChange,
}) => {
  const { t } = useTranslation();

  const { dataList, total } = dataExpenses;

  const columnDefExpenses = [
    {
      accessorKey: 'description',
      header: t('description'),
      cell: (info) => info.getValue()?.toUpperCase(),
    },
    {
      accessorKey: 'total',
      header: t('total'),
      cell: (info) => {
        const v = info.getValue();
        return typeof v === 'number'
          ? v.toLocaleString('es-CO', { style: 'currency', currency: 'COP' })
          : v;
      },
    },
    {
      accessorKey: 'paymentMethod',
      header: t('payment_method'),
      cell: (info) => {
        const v = info.getValue();
        return v ? t(paymentMethodLabelKey(v)) : null;
      },
    },
    {
      accessorKey: 'providerName',
      header: t('supplier'),
      cell: (info) => info.getValue(),
    },
    {
      accessorKey: 'receiptUrl',
      header: t('receipt_url'),
      cell: (info) => {
        const v = info.getValue();
        return v ? (
          <a href={v} target="_blank" rel="noopener noreferrer">
            {t('view_receipt')}
          </a>
        ) : null;
      },
    },
    {
      accessorKey: 'category',
      header: t('category'),
      cell: (info) => info.getValue()?.toUpperCase(),
    },
    {
      accessorKey: 'userExpenseCreatedName',
      header: t('created_by'),
      cell: (info) => {
        const userExpenseCreated = info.row.original.userExpenseCreatedName; // Accede al dato original de la fila
        return userExpenseCreated ? userExpenseCreated.toUpperCase() : null; // Retorna null para mantener la celda vacía
      },
    },

    {
      accessorKey: 'createdOn',
      header: t('created_on'),
      cell: (info) => format(new Date(info.getValue()), 'PPP'),
    },
    {
      accessorKey: 'userExpenseUpdatedName',
      header: t('updated_by'),
      cell: (info) => {
        const userExpenseUpdated = info.row.original.userExpenseUpdatedName; // Accede al dato original de la fila
        return userExpenseUpdated ? userExpenseUpdated.toUpperCase() : null; // Retorna null para mantener la celda vacía
      },
    },
    {
      accessorKey: 'updatedOn',
      header: t('updated_on'),
      cell: (info) => {
        const date = info.getValue();
        return date ? format(new Date(date), 'PPP') : null;
      },
    },
  ];

  const handleEditDialog = (row) => {
    onEditDialog(row);
  };

  return (
    <DataTable
      columns={columnDefExpenses}
      data={dataList}
      totalRows={total}
      handleRow={(row) => handleEditDialog(row)}
      pagination={pagination}
      onPaginationChange={onPaginationChange}
    />
  );
};

ExpensesDatatable.propTypes = {
  dataExpenses: PropTypes.shape({
    dataList: PropTypes.array,
    total: PropTypes.number,
  }).isRequired,
  onEditDialog: PropTypes.func.isRequired,
  pagination: PropTypes.object.isRequired,
  onPaginationChange: PropTypes.func.isRequired,
};
