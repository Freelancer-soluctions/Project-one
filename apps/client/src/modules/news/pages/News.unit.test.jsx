import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// Characterization tests: lock the CURRENT behavior of the News page
// before refactoring it (refactor-react-modules, task 14).

const mocks = vi.hoisted(() => ({
  triggerNews: vi.fn(),
  updateNewById: vi.fn(),
  createNew: vi.fn(),
  deleteNewById: vi.fn(),
}));

vi.mock('../api/newsAPI', () => ({
  useLazyGetAllNewsQuery: () => [
    mocks.triggerNews,
    { data: { data: [] }, isLoading: false, isFetching: false },
  ],
  useGetAllNewsStatusQuery: () => ({
    data: { data: [] },
    isLoading: false,
    isFetching: false,
  }),
  useUpdateNewByIdMutation: () => [mocks.updateNewById, { isLoading: false }],
  useCreateNewMutation: () => [mocks.createNew, { isLoading: false }],
  useDeleteNewByIdMutation: () => [mocks.deleteNewById, { isLoading: false }],
}));

vi.mock('../components/NewsDialog', () => ({
  NewsDialog: (props) =>
    // eslint-disable-next-line react/prop-types
    props.openDialog ? <div role="dialog" /> : null,
}));

// Radix needs ResizeObserver in jsdom.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

import i18n from '@/config/i18n';

import News from './News';

const renderPage = () =>
  render(
    <MemoryRouter>
      <News />
    </MemoryRouter>
  );

describe('News page (characterization)', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('en');
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('dispara la consulta de noticias al montar con página 1 y limit 20', async () => {
    renderPage();

    await waitFor(() => {
      expect(mocks.triggerNews).toHaveBeenCalledWith({
        page: 1,
        limit: 20,
      });
    });
  });

  it('abre el diálogo de alta al pulsar "Add"', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole('button', { name: /^add/i }));

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });
});
