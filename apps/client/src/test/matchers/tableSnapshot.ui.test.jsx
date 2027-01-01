import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

const FixtureTable = () => (
  <div>
    <h1>Wrapper title</h1>
    <table>
      <thead>
        <tr>
          <th>Name</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Alice</td>
        </tr>
      </tbody>
    </table>
  </div>
);

describe('toMatchTableSnapshot matcher', () => {
  it('snapshots only the table subtree', () => {
    const { container } = render(<FixtureTable />);
    expect(container).toMatchTableSnapshot('wrapper with table');
  });

  it('supports a selector inside the table', () => {
    const { container } = render(<FixtureTable />);
    expect(container).toMatchTableSnapshot('tbody tr', 'first row');
  });

  it('fails when no table exists', () => {
    const { container } = render(<div>No table here</div>);
    expect(() =>
      expect(container).toMatchTableSnapshot('missing table')
    ).toThrow(/no se encontró <table>/);
  });
});
