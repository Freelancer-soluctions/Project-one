import { expect, afterEach, beforeAll, afterAll, vi } from 'vitest';
import * as matchers from '@testing-library/jest-dom/matchers';
import { cleanup } from '@testing-library/react';
import * as fc from 'fast-check';

import i18n from '@/config/i18n';
import { registerTableSnapshotMatcher } from '@/test/matchers/tableSnapshot';

import { server } from './msw/server';

/**
 * Configuración global de fast-check (change `pbt-hardening`, tareas 4.3 y 6.3).
 * Misma precedencia que en `apps/server/tests/setupTest.ts`:
 * - `numRuns`: `PBT_NUMRUNS` > CI 1000 > local 100.
 * - `seed`: `PBT_SEED` > 42 en CI > aleatoria en local.
 * - `maxSkipsPerRun: 50`: una propiedad que descarta casi todo no está probando
 *   el SUT, así que se falla en vez de pasar en silencio.
 */
const envNumRuns = Number(process.env.PBT_NUMRUNS);
const envSeed = Number(process.env.PBT_SEED);
const numRuns =
  Number.isFinite(envNumRuns) && envNumRuns > 0
    ? envNumRuns
    : process.env.CI
      ? 1000
      : 100;
const seed = Number.isFinite(envSeed)
  ? envSeed
  : process.env.CI
    ? 42
    : undefined;

fc.configureGlobal({
  numRuns,
  maxSkipsPerRun: 50,
  ...(seed === undefined ? {} : { seed }),
});

// Shared mock for @tanstack/react-table - provides realistic flexRender
// that calls the cell function with context, avoiding conflicts between
// DataTable.unit.test.jsx and CellWithTooltip.unit.test.jsx when isolate: false
vi.mock('@tanstack/react-table', () => ({
  flexRender: (cellFn, context) => cellFn(context),
  getCoreRowModel: vi.fn(() => ({})),
  useReactTable: vi.fn(() => ({
    getHeaderGroups: vi.fn(() => []),
    getRowModel: vi.fn(() => ({ rows: [] })),
    getState: vi.fn(() => ({ pagination: { pageIndex: 0, pageSize: 10 } })),
    getPageCount: vi.fn(() => 0),
    setPageIndex: vi.fn(),
    setPageSize: vi.fn(),
    firstPage: vi.fn(),
    previousPage: vi.fn(),
    nextPage: vi.fn(),
    lastPage: vi.fn(),
    getCanPreviousPage: vi.fn(() => false),
    getCanNextPage: vi.fn(() => false),
    getRowCount: vi.fn(() => 0),
  })),
  getFilteredRowModel: vi.fn(() => ({})),
  getSortedRowModel: vi.fn(() => ({})),
}));

// Explicitly extend expect with jest-dom matchers at runtime
// This ensures matchers are registered on the correct expect instance
// when using pool: 'forks' with isolate: false (CI mode)
expect.extend(matchers);
// Subtree custom matcher (change `ci-snapshot-test-optimization`, D6):
// captura solo el subárbol `<table>` en vez del container completo.
registerTableSnapshotMatcher(expect);

// MSW lifecycle
// Ciclo de vida oficial de MSW:
// listen() → inicia servidor
// resetHandlers() → evita contaminación entre tests
// close() → limpia recursos
beforeAll(() => {
  server.listen();
});

// cleanup should run after each tes
afterEach(() => {
  server.resetHandlers();
  cleanup();
});

afterAll(() => server.close());

// Set up i18n for testing
beforeAll(() => {
  // Initialize i18n for tests
  if (i18n) {
    i18n.init({
      lng: 'en', // Set to English for tests
      fallbackLng: 'en',
    });
  }
});
