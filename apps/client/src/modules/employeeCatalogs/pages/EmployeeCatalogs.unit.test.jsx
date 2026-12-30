import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeAll, describe, expect, it, vi } from 'vitest';

// Characterization: lock the tab composition of the EmployeeCatalogs page
// before splitting components/index.jsx (refactor-react-modules).

vi.mock('@/api/employeesApi', () => {
  const stub = () => vi.fn();
  return {
    useLazyGetAllPositionsQuery: stub,
    useCreatePositionMutation: stub,
    useUpdatePositionByIdMutation: stub,
    useDeletePositionByIdMutation: stub,
    useLazyGetAllDepartmentsQuery: stub,
    useCreateDepartmentMutation: stub,
    useUpdateDepartmentByIdMutation: stub,
    useDeleteDepartmentByIdMutation: stub,
  };
});

vi.mock('../components/EmployeeCatalogManager', async () => {
  const { default: PropTypes } = await import('prop-types');
  const EmployeeCatalogManager = ({ config }) => (
    <div data-testid="manager">{config.kind}</div>
  );
  EmployeeCatalogManager.propTypes = {
    config: PropTypes.shape({ kind: PropTypes.string }).isRequired,
  };
  return { EmployeeCatalogManager };
});

import i18n from '@/config/i18n';

import EmployeeCatalogs from './EmployeeCatalogs';

describe('EmployeeCatalogs page (characterization)', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('en');
  });

  it('muestra por defecto el gestor de puestos y cambia al de departamentos', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <EmployeeCatalogs />
      </MemoryRouter>
    );

    expect(screen.getByTestId('manager')).toHaveTextContent('position');

    await user.click(screen.getByRole('tab', { name: /departments/i }));

    expect(screen.getByTestId('manager')).toHaveTextContent('department');
  });
});
