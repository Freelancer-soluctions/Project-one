import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { isVolatileValue } from './volatileFields';

const UUID = '550e8400-e29b-41d4-a716-446655440000';
const ISO_TIMESTAMP = '2026-01-15T10:00:00.000Z';

describe('volatile snapshot serializer', () => {
  it('detects volatile values but keeps deterministic ids', () => {
    expect(isVolatileValue(UUID)).toBe(true);
    expect(isVolatileValue(ISO_TIMESTAMP)).toBe(true);
    expect(isVolatileValue('random-abc123')).toBe(true);
    expect(isVolatileValue('radix-:r0:')).toBe(false);
  });

  it('strips volatile fields from plain objects', () => {
    expect({
      id: UUID,
      label: 'stable label',
      createdAt: ISO_TIMESTAMP,
      nested: { uuid: UUID, name: 'kept' },
    }).toMatchInlineSnapshot(`
      {
        "createdAt": "<volatile>",
        "id": "<volatile>",
        "label": "stable label",
        "nested": {
          "name": "kept",
          "uuid": "<volatile>",
        },
      }
    `);
  });

  it('strips volatile DOM attributes from rendered components', () => {
    const { container } = render(
      <div id={UUID} data-timestamp={ISO_TIMESTAMP} data-stable="keep">
        <span data-uuid={UUID} />
      </div>
    );
    expect(container.firstChild).toMatchInlineSnapshot(`
      <div
        data-stable="keep"
      >
        <span />
      </div>
    `);
  });

  it('keeps deterministic DOM ids unchanged', () => {
    const { container } = render(<div id="radix-:r0:">stable</div>);
    expect(container.firstChild).toMatchInlineSnapshot(`
      <div
        id="radix-:r0:"
      >
        stable
      </div>
    `);
  });
});
