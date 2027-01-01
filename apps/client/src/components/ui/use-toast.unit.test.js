import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { config, takeNodeMinimalHeap, tagObject } from '@memlab/core';

import { toast } from './use-toast';

// El logger de memlab no debe ensuciar la salida del run.
config.muteConsole = true;

describe('use-toast — retención de memoria (memlab)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('libera el payload de un toast tras REMOVE_TOAST', async () => {
    let payload = { marker: 'toast-retention-release' };
    tagObject(payload, 'toast-retention-release');

    const handle = toast({ title: 'Retención', payload });

    // Mientras el toast está activo, el payload queda retenido en memoria.
    const retainedHeap = await takeNodeMinimalHeap();
    expect(retainedHeap.hasObjectWithTag('toast-retention-release')).toBe(true);

    // Dismiss + REMOVE_TOAST (TOAST_REMOVE_DELAY = 1000000 ms) sueltan la
    // referencia; tras GC el objeto etiquetado ya no debe estar en el heap.
    // Se anula también la referencia local del test para no retenerlo aquí.
    payload = null;
    handle.dismiss();
    await vi.advanceTimersByTimeAsync(1000000);

    const releasedHeap = await takeNodeMinimalHeap();
    expect(releasedHeap.hasObjectWithTag('toast-retention-release')).toBe(
      false
    );
  }, 30000);
});
