import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Cobertura de los delegadores restantes del service de settings (Outcome A
 * del gate de cobertura server). Todos son traducciones delgadas sobre el dao:
 * el contrato que fijan es QUÉ payload recibe el dao (columnas planas,
 * `createdOn` solo en alta, `updatedOn` solo en actualización, ids normalizados
 * con `Number`), que es exactamente lo que Prisma rechazaría en runtime si se
 * construyera mal.
 *
 * El dao se mockea por completo: ningún camino toca Prisma ni la BD, y los
 * tipos se preservan con casts en los mocks (mismo patrón que
 * `settings-patch-display.unit.test.ts`).
 */

vi.mock('./dao.js', () => ({
  getSettingsById: vi.fn(),
  createOrUpdateSettingsLanguage: vi.fn(),
  createOrUpdateSettingsDisplay: vi.fn(),
  getAllProductCategories: vi.fn(),
  createProductCategory: vi.fn(),
  updateProductCategory: vi.fn(),
  deleteProductCategory: vi.fn(),
  patchSettingsById: vi.fn(),
}));

import {
  getSettingsById as getSettingsByIdDao,
  createOrUpdateSettingsLanguage as createOrUpdateSettingsLanguageDao,
  createOrUpdateSettingsDisplay as createOrUpdateSettingsDisplayDao,
  getAllProductCategories as getAllProductCategoriesDao,
  updateProductCategory as updateProductCategoryDao,
  deleteProductCategory as deleteProductCategoryDao,
} from './dao.js';
import {
  getSettingsById,
  createOrUpdateSettingsLanguage,
  createOrUpdateSettingsDisplay,
  getAllProductCategories,
  updateProductCategoryById,
  deleteProductCategoryById,
} from './service.js';
import type {
  ProductCategory,
  ProductCategoryServiceResult,
  Setting,
} from './types.js';

const mockedGetByIdDao = vi.mocked(getSettingsByIdDao);
const mockedLangDao = vi.mocked(createOrUpdateSettingsLanguageDao);
const mockedDisplayDao = vi.mocked(createOrUpdateSettingsDisplayDao);
const mockedCategoriesDao = vi.mocked(getAllProductCategoriesDao);
const mockedUpdateCategoryDao = vi.mocked(updateProductCategoryDao);
const mockedDeleteCategoryDao = vi.mocked(deleteProductCategoryDao);

describe('settings service – delegadores (unit)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedGetByIdDao.mockResolvedValue({ id: 1 } as unknown as Setting);
    mockedLangDao.mockResolvedValue({ id: 1 } as unknown as Setting);
    mockedDisplayDao.mockResolvedValue({ id: 1 } as unknown as Setting);
    mockedCategoriesDao.mockResolvedValue(
      [] as unknown as ProductCategoryServiceResult
    );
    mockedUpdateCategoryDao.mockResolvedValue({} as unknown as ProductCategory);
    mockedDeleteCategoryDao.mockResolvedValue({} as unknown as ProductCategory);
  });

  it('getSettingsById normaliza el id y delega en el dao', async () => {
    await getSettingsById(4);

    expect(mockedGetByIdDao).toHaveBeenCalledExactlyOnceWith(4);
  });

  it('createOrUpdateSettingsLanguage hace upsert por userId (ignora id del body) con createdOn y updatedOn', async () => {
    await createOrUpdateSettingsLanguage({ id: 999, language: 'en' }, 7);

    // Sin lectura previa: un solo upsert atómico (sin carrera check-then-create).
    expect(mockedGetByIdDao).not.toHaveBeenCalled();
    expect(mockedLangDao).toHaveBeenCalledOnce();
    const [payload, user] = mockedLangDao.mock.calls[0]!;

    // 999 (id ajeno en el body) se ignora; la fila se resuelve por token userId.
    expect(user).toBe(7);
    expect(payload).toEqual({
      language: 'en',
      createdOn: expect.any(Date),
      updatedOn: expect.any(Date),
    });
  });

  it('createOrUpdateSettingsDisplay hace upsert por userId desplegando las opciones como columnas planas', async () => {
    await createOrUpdateSettingsDisplay(
      { id: 999, displayOptions: { displayEvents: true, displayNotes: false } },
      3
    );

    expect(mockedGetByIdDao).not.toHaveBeenCalled();
    expect(mockedDisplayDao).toHaveBeenCalledOnce();
    const [payload, user] = mockedDisplayDao.mock.calls[0]!;

    expect(user).toBe(3);
    // Columnas planas, NUNCA anidadas bajo `displayOptions`.
    expect(payload).toEqual({
      displayEvents: true,
      displayNotes: false,
      createdOn: expect.any(Date),
      updatedOn: expect.any(Date),
    });
    expect(payload).not.toHaveProperty('displayOptions');
  });

  it('updateProductCategoryById adjunta updatedOn y normaliza el id del filtro', async () => {
    await updateProductCategoryById(12, { description: 'Bebidas' });

    expect(mockedUpdateCategoryDao).toHaveBeenCalledOnce();
    const [updateData, where] = mockedUpdateCategoryDao.mock.calls[0]!;

    expect(updateData).toEqual({
      description: 'Bebidas',
      updatedOn: expect.any(Date),
    });
    expect(where).toEqual({ id: 12 });
  });

  it('deleteProductCategoryById normaliza el id antes de delegar', async () => {
    await deleteProductCategoryById(15);

    expect(mockedDeleteCategoryDao).toHaveBeenCalledExactlyOnceWith({ id: 15 });
  });

  it('getAllProductCategories pagina de forma segura y pasa filtros al dao', async () => {
    await getAllProductCategories({
      description: 'Viajes',
      limit: 5,
      page: 2,
    });

    expect(mockedCategoriesDao).toHaveBeenCalledExactlyOnceWith(
      'Viajes',
      undefined,
      5,
      5
    );
    // page 2 × limit 5 → skip 5, take 5; code sin filtro viaja como undefined.
  });
});
