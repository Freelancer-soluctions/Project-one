import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';

import { TooltipProvider } from '@/components/ui/tooltip';

import { CellWithTooltip } from './cellWithTooltip';

describe('CellWithTooltip - Unit', () => {
  it('renders cell content', () => {
    const mockCell = {
      column: {
        columnDef: {
          cell: () => 'CellContent',
        },
      },
      getContext: vi.fn(() => ({})),
    };

    render(
      <TooltipProvider>
        <CellWithTooltip cell={mockCell} />
      </TooltipProvider>
    );
    expect(screen.getByText('CellContent')).toBeInTheDocument();
  });
});
