import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// Characterization tests: lock the CURRENT behavior of the Notes page
// before refactoring it (refactor-react-modules, task 15).

const mocks = vi.hoisted(() => ({
  useGetAllNotesQuery: vi.fn(() => ({
    data: { data: [] },
    isLoading: false,
    isFetching: false,
  })),
  subscribe: vi.fn(() => vi.fn()),
  dispatch: vi.fn(),
}));

vi.mock('@/api/notesAPI', () => {
  const idle = () => [vi.fn(), { isLoading: false }];
  return {
    useGetAllNotesQuery: mocks.useGetAllNotesQuery,
    useCreateNoteMutation: idle,
    useUpdateNoteColumIdMutation: idle,
    useUpdateNoteByIdMutation: idle,
    useDeleteNoteByIdMutation: idle,
    useCreateHashtagMutation: idle,
    useUpdateHashtagMutation: idle,
    useDeleteHashtagMutation: idle,
    useGetAllHashtagsQuery: () => ({ data: { data: [] }, isLoading: false }),
    default: { util: { invalidateTags: (tags) => ({ type: 'inv', tags }) } },
  };
});

vi.mock('react-redux', async (importOriginal) => ({
  ...(await importOriginal()),
  useDispatch: () => mocks.dispatch,
}));

vi.mock('@/hooks/useNotificationStream', () => ({
  useNotificationStream: () => ({ subscribe: mocks.subscribe }),
}));

// Only the event-name constant is read by the page; importing the real client
// pulls config/axios and a store cycle that breaks module evaluation in tests.
vi.mock('@/lib/sseClient', () => ({
  SSE_EVENTS: { MENTION_READ: 'mention:read' },
  default: {},
}));

vi.mock('@/hooks/useMentionNotifications', () => ({
  useMentionNotifications: vi.fn(),
}));

vi.mock('../components/NotesFilters', () => ({
  NotesFilters: () => <div data-testid="notes-filters" />,
}));

vi.mock('../components/NotesCreateDialog', () => ({
  NotesCreateDialog: () => <div data-testid="notes-create" />,
}));

vi.mock('../components/NotesColumn', () => ({
  NotesColumn: () => <div data-testid="notes-column" />,
}));

// The components barrel re-exports these too; stub them so no API layer loads.
vi.mock('../components/NotesCard', () => ({
  NotesCard: () => null,
}));

vi.mock('../components/NotesEditDialog', () => ({
  NotesEditDialog: () => null,
}));

vi.mock('../components/NotesViewDialog', () => ({
  NotesViewDialog: () => null,
}));

// Radix needs ResizeObserver in jsdom.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

import i18n from '@/config/i18n';

import Notes from './Notes';

const renderPage = (state) =>
  render(
    <MemoryRouter initialEntries={[{ pathname: '/notes', state }]}>
      <Notes />
    </MemoryRouter>
  );

describe('Notes page (characterization)', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('en');
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renderiza filtros, botón de alta y columnas del tablero', () => {
    renderPage();

    expect(screen.getByTestId('notes-filters')).toBeInTheDocument();
    expect(screen.getByTestId('notes-create')).toBeInTheDocument();
    expect(screen.getByTestId('notes-column')).toBeInTheDocument();
  });

  it('consulta las notas con los filtros iniciales por defecto', () => {
    renderPage();

    expect(mocks.useGetAllNotesQuery).toHaveBeenCalledWith({
      searchTerm: '',
      statusCode: '',
      isFavorite: false,
      scope: 'mine',
    });
  });

  it('toma filtro y scope iniciales de location.state', () => {
    renderPage({ filter: 'DONE', scope: 'all' });

    expect(mocks.useGetAllNotesQuery).toHaveBeenCalledWith(
      expect.objectContaining({ statusCode: 'DONE', scope: 'all' })
    );
  });

  it('se suscribe al evento de mención leída por SSE', async () => {
    renderPage();

    await waitFor(() => {
      expect(mocks.subscribe).toHaveBeenCalledWith(
        expect.any(String),
        expect.any(Function)
      );
    });
  });
});
