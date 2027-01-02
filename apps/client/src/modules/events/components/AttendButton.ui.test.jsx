import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const { registerMock, cancelMock } = vi.hoisted(() => ({
  registerMock: vi.fn(),
  cancelMock: vi.fn(),
}));

vi.mock('@/api/eventsAPI', () => ({
  useRegisterForEventMutation: () => [registerMock, { isLoading: false }],
  useCancelRegistrationMutation: () => [cancelMock, { isLoading: false }],
}));

import { AttendButton } from './AttendButton';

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

const renderButton = (props = {}) => {
  const onStatusChange = vi.fn();
  render(
    <AttendButton
      eventId={12}
      userStatus={null}
      onStatusChange={onStatusChange}
      {...props}
    />
  );
  return { onStatusChange };
};

describe('AttendButton – RSVP actions (UI)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    registerMock.mockReturnValue({
      unwrap: () => Promise.resolve({ id: 1, status: 'WAITLIST' }),
    });
    cancelMock.mockReturnValue({
      unwrap: () => Promise.resolve({ id: 1, status: 'CANCELLED' }),
    });
  });

  it('registers the current user and notifies parent on success', async () => {
    const user = userEvent.setup();
    const { onStatusChange } = renderButton({ eventId: 12, userStatus: null });

    await user.click(screen.getByRole('button', { name: /register/i }));

    await waitFor(() => expect(registerMock).toHaveBeenCalledWith(12));
    await waitFor(() => expect(onStatusChange).toHaveBeenCalledTimes(1));
  });

  it('cancels a CONFIRMED registration', async () => {
    const user = userEvent.setup();
    const { onStatusChange } = renderButton({
      eventId: 13,
      userStatus: 'CONFIRMED',
    });

    await user.click(
      screen.getByRole('button', { name: /cancel registration/i })
    );

    await waitFor(() => expect(cancelMock).toHaveBeenCalledWith(13));
    await waitFor(() => expect(onStatusChange).toHaveBeenCalledTimes(1));
  });

  it('leaves the waitlist for WAITLIST status', async () => {
    const user = userEvent.setup();
    renderButton({ eventId: 14, userStatus: 'WAITLIST' });

    await user.click(screen.getByRole('button', { name: /leave waitlist/i }));

    await waitFor(() => expect(cancelMock).toHaveBeenCalledWith(14));
  });

  it('shows the backend error and does not notify parent on failure', async () => {
    const user = userEvent.setup();
    registerMock.mockReturnValue({
      unwrap: () =>
        Promise.reject({ data: { message: 'Event is at capacity' } }),
    });
    const { onStatusChange } = renderButton({ eventId: 15, userStatus: null });

    await user.click(screen.getByRole('button', { name: /register/i }));

    await waitFor(() =>
      expect(screen.getByText('Event is at capacity')).toBeInTheDocument()
    );
    expect(onStatusChange).not.toHaveBeenCalled();
  });
});
