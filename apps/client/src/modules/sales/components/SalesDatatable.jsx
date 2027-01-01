import { useTranslation } from 'react-i18next';
import { format } from 'date-fns';
import PropTypes from 'prop-types';

import { DataTable } from '@/components/dataTable/dataTable';
import { StatusBadge } from '@/components/statusBadge/StatusBadge';

export const SalesDatatable = ({
  dataSales,
  onEditDialog,
  pagination,
  onPaginationChange,
}) => {
  const { t } = useTranslation();
  const { dataList, total } = dataSales.data;

  const columnDefSales = [
    {
      accessorKey: 'client.name',
      header: t('client'),
      cell: (info) => info.getValue()?.toUpperCase(),
    },
    {
      accessorKey: 'total',
      header: t('total'),
      cell: (info) =>
        info
          .getValue()
          ?.toLocaleString('es-CO', { style: 'currency', currency: 'COP' }),
    },
    {
      accessorKey: 'status',
      header: t('status'),
      enableColumnFilter: false, // Status is filtered server-side.
      cell: (info) => <StatusBadge status={info.getValue()} />,
    },
    {
      accessorKey: 'saleDetail',
      header: t('products'),
      cell: (info) => info.getValue()?.length || 0,
    },
    {
      accessorKey: 'createdOn',
      header: t('created_on'),
      cell: (info) => format(new Date(info.getValue()), 'PPP'),
    },
    {
      accessorKey: 'userSaleCreated.name',
      header: t('created_by'),
      cell: (info) => {
        const userSaleCreated = info.row.original.userSaleCreated; // Accede al dato original de la fila
        return userSaleCreated?.name
          ? userSaleCreated.name.toUpperCase()
          : null; // Retorna null para mantener la celda vacía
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
    {
      accessorKey: 'userSaleUpdated.name',
      header: t('updated_by'),
      cell: (info) => {
        const userSaleUpdated = info.row.original.userSaleUpdated; // Accede al dato original de la fila
        return userSaleUpdated?.name
          ? userSaleUpdated.name.toUpperCase()
          : null; // Retorna null para mantener la celda vacía
      },
    },
  ];

  return (
    <DataTable
      columns={columnDefSales}
      data={dataList}
      totalRows={total}
      handleRow={onEditDialog}
      pagination={pagination}
      onPaginationChange={onPaginationChange}
    />
  );
};

SalesDatatable.propTypes = {
  dataSales: PropTypes.object.isRequired,
  onEditDialog: PropTypes.func.isRequired,
  pagination: PropTypes.object.isRequired,
  onPaginationChange: PropTypes.func.isRequired,
};
