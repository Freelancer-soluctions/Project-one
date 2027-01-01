import { useState } from 'react';
import PropTypes from 'prop-types';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { EventFiltersForm } from './EventFiltersForm';

beforeAll(() => {
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.setPointerCapture = () => {};
  Element.prototype.releasePointerCapture = () => {};
  Element.prototype.scrollIntoView = () => {};
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

const EVENT_TYPES = [
  { id: 1, code: 'C01', description: 'Session' },
  { id: 2, code: 'C02', description: 'Conference' },
];

const EMPTY_FILTERS = {
  type: '',
  dateFrom: '',
  dateTo: '',
  speaker: '',
  status: 'all',
  modality: 'all',
};

/** Wrapper controlado: replica cómo Events.jsx mantiene el estado `filters`. */
const StatefulForm = ({ onFilterChange, onClearFilters, ...props }) => {
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  return (
    <EventFiltersForm
      searchQuery=""
      setSearchQuery={() => {}}
      setIsDialogOpen={() => {}}
      setEvent={() => {}}
      eventTypes={EVENT_TYPES}
      filters={filters}
      onFilterChange={(field, value) => {
        setFilters((prev) => ({ ...prev, [field]: value }));
        onFilterChange?.(field, value);
      }}
      onClearFilters={onClearFilters}
      {...props}
    />
  );
};

StatefulForm.propTypes = {
  onFilterChange: PropTypes.func,
  onClearFilters: PropTypes.func,
};

const renderForm = (overrides = {}) => {
  const onFilterChange = vi.fn();
  const onClearFilters = vi.fn();
  render(
    <StatefulForm
      onFilterChange={onFilterChange}
      onClearFilters={onClearFilters}
      {...overrides}
    />
  );
  return { onFilterChange, onClearFilters };
};

describe('EventFiltersForm – advanced filters (UI)', () => {
  it('renders controls for type, speaker, date range, status and modality', () => {
    renderForm();

    expect(screen.getByLabelText(/speaker/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/start date/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/end date/i)).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: /type/i })).toBeInTheDocument();
    expect(
      screen.getByRole('combobox', { name: /status/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('combobox', { name: /modality/i })
    ).toBeInTheDocument();
  });

  it('reports speaker changes through onFilterChange', async () => {
    const user = userEvent.setup();
    const { onFilterChange } = renderForm();

    await user.type(screen.getByLabelText(/speaker/i), 'Ana');

    expect(onFilterChange).toHaveBeenLastCalledWith('speaker', 'Ana');
  });

  it('reports modality selection through onFilterChange', async () => {
    const user = userEvent.setup();
    const { onFilterChange } = renderForm();

    await user.click(screen.getByRole('combobox', { name: /modality/i }));
    await user.click(await screen.findByRole('option', { name: /^online$/i }));

    expect(onFilterChange).toHaveBeenCalledWith('modality', 'ONLINE');
  });

  it('reports event type selection through onFilterChange', async () => {
    const user = userEvent.setup();
    const { onFilterChange } = renderForm();

    await user.click(screen.getByRole('combobox', { name: /type/i }));
    await user.click(
      await screen.findByRole('option', { name: /conference/i })
    );

    expect(onFilterChange).toHaveBeenCalledWith('type', '2');
  });

  it('clears every filter when clicking clear', async () => {
    const user = userEvent.setup();
    const { onClearFilters } = renderForm();

    await user.click(screen.getByRole('button', { name: /clear/i }));

    expect(onClearFilters).toHaveBeenCalledTimes(1);
  });
});
