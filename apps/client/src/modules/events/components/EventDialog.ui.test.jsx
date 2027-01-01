import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { EventDialog } from './EventDialog';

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

const dataTypes = [
  { id: 1, code: 'C01', description: 'Session' },
  { id: 2, code: 'C02', description: 'Conference' },
];

const editEvent = (overrides = {}) => ({
  id: 7,
  title: 'Evento original',
  description: 'Descripción original',
  speaker: 'Speaker A',
  eventDate: '2099-01-15T12:00:00',
  startTime: '09:00',
  endTime: '10:00',
  modality: 'IN_PERSON',
  location: 'Sala 1',
  meetingUrl: null,
  eventTypeId: 2,
  ...overrides,
});

const renderDialog = (props = {}) => {
  const onSubmit = vi.fn();
  const onOpenChange = vi.fn();
  const { unmount } = render(
    <EventDialog
      open
      onOpenChange={onOpenChange}
      onSubmit={onSubmit}
      event={{}}
      dataTypes={dataTypes}
      {...props}
    />
  );
  return { onSubmit, onOpenChange, unmount };
};

describe('EventDialog – form rendering and submit (UI)', () => {
  it('renders the create form when opened', () => {
    renderDialog();

    expect(screen.getByText('Nuevo Evento')).toBeInTheDocument();
    expect(document.querySelector('#events-form')).not.toBeNull();
    expect(document.querySelector('#title')).not.toBeNull();
  });

  it('resets the form with the event values in edit mode and submits only dirty fields', async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderDialog({
      event: editEvent({
        modality: 'ONLINE',
        meetingUrl: 'https://example.com/meeting',
        location: null,
      }),
    });

    const title = document.querySelector('#title');
    expect(title.value).toBe('Evento original');

    await user.clear(title);
    await user.type(title, 'Evento actualizado');

    const submit = document.querySelector('#events-form button[type="submit"]');
    await user.click(submit);

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    const payload = onSubmit.mock.calls[0][0];
    expect(payload.id).toBe(7);
    expect(payload.body).toMatchObject({ title: 'Evento actualizado' });
  });

  it('renders IN_PERSON events with a location field and no meetingUrl field', () => {
    renderDialog({ event: editEvent() });

    expect(document.querySelector('#location')).not.toBeNull();
    expect(document.querySelector('#meetingUrl')).toBeNull();
  });

  it('renders ONLINE events without a location field', () => {
    renderDialog({
      event: editEvent({
        modality: 'ONLINE',
        meetingUrl: 'https://example.com/meeting',
        location: null,
      }),
    });

    expect(document.querySelector('#meetingUrl')).not.toBeNull();
    expect(document.querySelector('#location')).toBeNull();
  });

  it('enables reminders by default and reflects the event flag in edit mode', () => {
    const { unmount } = renderDialog({ event: {} });
    expect(screen.getByRole('checkbox').getAttribute('aria-checked')).toBe(
      'true'
    );
    unmount();

    renderDialog({ event: editEvent({ remindersEnabled: false }) });
    expect(screen.getByRole('checkbox').getAttribute('aria-checked')).toBe(
      'false'
    );
  });

  it('renders HYBRID events with both meetingUrl and location fields', () => {
    renderDialog({
      event: editEvent({
        modality: 'HYBRID',
        meetingUrl: 'https://example.com/meeting',
        location: 'Sala 1',
      }),
    });

    expect(document.querySelector('#meetingUrl')).not.toBeNull();
    expect(document.querySelector('#location')).not.toBeNull();
  });
});
