import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';

// Componente DOM-heavy: diálogo con portal, overlay y gestión de foco real.
// Corre en Chromium vía Browser Mode (ver `vitest.browser.config.js`).
describe('Dialog — Browser Mode', () => {
  it('abre el contenido en el portal al hacer click en el trigger', async () => {
    render(
      <Dialog>
        <DialogTrigger>Open dialog</DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit profile</DialogTitle>
            <DialogDescription>Make changes here.</DialogDescription>
          </DialogHeader>
        </DialogContent>
      </Dialog>
    );

    expect(screen.queryByRole('dialog')).toBeNull();
    await screen.getByText('Open dialog').click();
    expect(await screen.findByRole('dialog')).toBeTruthy();
    expect(screen.getByText('Edit profile')).toBeTruthy();
  });
});
