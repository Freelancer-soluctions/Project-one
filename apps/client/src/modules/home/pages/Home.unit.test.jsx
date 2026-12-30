import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

// Characterization tests: lock the CURRENT layout of the Home page (the
// nested route renders inside <main>, the stock alerts query is issued)
// before refactoring it (refactor-react-modules, task 12).

const mocks = vi.hoisted(() => ({
  useGetStockAlertsQuery: vi.fn(() => ({ data: { data: [] } })),
}));

vi.mock('@/hooks/useUserSettings', () => ({
  useUserSettings: () => ({ settings: {} }),
}));

vi.mock('@/api/stockAPI', () => ({
  useGetStockAlertsQuery: mocks.useGetStockAlertsQuery,
}));

vi.mock('../components/Navbar', () => ({
  default: () => <div data-testid="navbar" />,
}));

vi.mock('../components/SideBar', () => ({
  default: () => <nav aria-label="sidebar" />,
}));

import Home from './Home';

describe('Home page (characterization)', () => {
  it('renderiza la navegación y el contenido de la ruta hija dentro de main', async () => {
    render(
      <MemoryRouter initialEntries={['/home/child']}>
        <Routes>
          <Route path="/home" element={<Home />}>
            <Route path="child" element={<p>contenido hijo</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText('contenido hijo')).toBeInTheDocument();
    expect(screen.getByTestId('navbar')).toBeInTheDocument();
    expect(
      screen.getByRole('navigation', { name: 'sidebar' })
    ).toBeInTheDocument();
    expect(screen.getByRole('main')).toContainElement(
      screen.getByText('contenido hijo')
    );
  });

  it('consulta las alertas de stock al montar', () => {
    render(
      <MemoryRouter initialEntries={['/home']}>
        <Routes>
          <Route path="/home" element={<Home />} />
        </Routes>
      </MemoryRouter>
    );

    expect(mocks.useGetStockAlertsQuery).toHaveBeenCalled();
  });
});
