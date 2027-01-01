import { expect, afterEach } from 'vitest';
import * as matchers from '@testing-library/jest-dom/matchers';
import { cleanup } from '@testing-library/react';

expect.extend(matchers);

// No MSW — unit tests son aislados, sin red
afterEach(() => {
  cleanup();
});
