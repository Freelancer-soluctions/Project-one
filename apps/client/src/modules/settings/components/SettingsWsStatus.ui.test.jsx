import { render } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';

import { SettingsWsStatus } from './SettingsWsStatus';

vi.mock('@/hooks/useNotificationStream', () => ({
  useNotificationStream: () => ({ isConnected: true, isError: false }),
}));

describe('SettingsWsStatus - UI snapshot', () => {
  it('renders the connected status card', () => {
    const { container } = render(<SettingsWsStatus />);
    const [cardHeader, cardContent] = container.firstChild.children;
    const [indicator, details] = cardContent.children;

    // G4 segmentación: la tarjeta completa serializa ~74 líneas, así que se
    // captura el título, el indicador y los detalles por separado.
    expect(cardHeader.querySelector('h3')).toMatchInlineSnapshot(
      `
      <h3
        class="font-semibold leading-none tracking-tight flex items-center gap-2"
      >
        <svg
          class="w-5 h-5 text-green-500"
          fill="none"
          height="1em"
          stroke="currentColor"
          stroke-linecap="round"
          stroke-linejoin="round"
          stroke-width="2"
          viewBox="0 0 24 24"
          width="1em"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M12 20h.01"
          />
          <path
            d="M2 8.82a15 15 0 0 1 20 0"
          />
          <path
            d="M5 12.859a10 10 0 0 1 14 0"
          />
          <path
            d="M8.5 16.429a5 5 0 0 1 7 0"
          />
        </svg>
        Notification Stream
      </h3>
    `,
      'websocket status title with wifi icon'
    );
    expect(indicator).toMatchInlineSnapshot(
      `
      <div
        class="flex items-center gap-3"
      >
        <span
          class="inline-block w-3 h-3 rounded-full bg-green-500"
        />
        <span
          class="text-sm font-medium"
        >
          Connected
        </span>
      </div>
    `,
      'connected indicator dot and label'
    );
    expect(details).toMatchInlineSnapshot(
      `
      <div
        class="space-y-2 text-sm text-muted-foreground"
      >
        <div
          class="flex items-center gap-2"
        >
          <span
            class="font-medium min-w-[120px]"
          >
            Status
            :
          </span>
          <div
            class="inline-flex items-center rounded-md border px-2.5 py-0.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 border-transparent bg-primary text-primary-foreground shadow hover:bg-primary/80"
          >
            Active
          </div>
        </div>
      </div>
    `,
      'status details with active badge'
    );
  });
});
