import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { PayrollDialog } from './PayrollDialog';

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

const EMPLOYEES = [
  { id: 1, name: 'Ana', lastName: 'Pérez', salaryType: 'HOURLY' },
  { id: 2, name: 'Luis', lastName: 'Lee', salaryType: 'MONTHLY' },
];

const renderDialog = (props = {}) => {
  const onSubmit = vi.fn();
  render(
    <PayrollDialog
      openDialog
      onCloseDialog={() => {}}
      selectedRow={{}}
      onSubmit={onSubmit}
      onDeleteById={() => {}}
      actionDialog="Add payroll"
      dataEmployees={EMPLOYEES}
      {...props}
    />
  );
  return { onSubmit };
};

const selectOption = async (user, comboboxIndex, optionName) => {
  await user.click(screen.getAllByRole('combobox')[comboboxIndex]);
  await user.click(await screen.findByRole('option', { name: optionName }));
};

describe('PayrollDialog — salary type payload', () => {
  it('omits server-owned fields and submits zero extraHours for HOURLY', async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderDialog();

    await selectOption(user, 0, 'Ana Pérez');
    await selectOption(user, 1, 'January');
    await user.type(screen.getByPlaceholderText('Enter the year'), '2026');
    await user.type(screen.getByPlaceholderText('Enter the base salary'), '5');
    await user.click(screen.getByRole('button', { name: /^save$/i }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));

    const payload = onSubmit.mock.calls[0][0];
    expect(payload).toMatchObject({
      employeeId: 1,
      month: 1,
      year: 2026,
      baseSalary: 5,
      extraHours: 0,
      deductions: 0,
    });
    expect(payload).not.toHaveProperty('salaryType');
    expect(payload).not.toHaveProperty('totalPayment');
    expect(
      Object.values(payload).every(
        (value) => typeof value !== 'number' || Number.isFinite(value)
      )
    ).toBe(true);
  });
});
