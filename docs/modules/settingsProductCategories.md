# Módulo: SettingsProductCategories (Categorías de Producto) — Client-only

> Documentación técnica **actualizada** del módulo **SettingsProductCategories**.
> arc42 / C4 / IEEE 1016 · Frontend (React) sobre API de `settings`.
> Backend: **No aplica como módulo propio** (consume `/api/v1/settings/product/categories`, documentado en `settings.md`). Client: `apps/client/src/modules/settingsProductCategories/`.
> **Estado real**: CRUD de categorías de producto operativo; se renderiza embebido en la pestaña Producto de Settings. Última revisión: 2026-12-28.

---

## 1. Metadatos

| Campo            | Valor                                                                 |
| ---------------- | --------------------------------------------------------------------- |
| **Módulo**       | `settingsProductCategories` (client-only)                             |
| **Estado real**  | Operativo (CRUD de categorías dentro de Settings → Producto)          |
| **Path Server**  | No aplica (API en `apps/server/src/modules/settings/`)                |
| **Path Client**  | `apps/client/src/modules/settingsProductCategories/` (`.jsx`, `.js`)  |
| **Base URL API** | No aplica (usa `/api/v1/settings/product/categories`)                 |
| **Ruta UI**      | Sin ruta propia: embebido en `/home/settings` (`SettingsProduct.jsx`) |

---

## 2. Introducción y Objetivos

Gestión de **categorías de producto** (`productCategories`: `code` ≤3, `description` ≤50) desde la UI: listado paginado con filtros, alta, edición y borrado. Las categorías se usan luego en el módulo `products`.

**Funcionalidades previstas:**

- Listado paginado con filtros `code`/`description`.
- Diálogo de alta/edición con validación Zod (`code` ≤3 obligatorio, `description` obligatoria).
- Borrado con confirmación y alertas de éxito/error.
- Integración como pestaña/sección "Producto" de la página Settings.

**Funcionalidades operativas hoy:** todas las anteriores.

---

## 3. Contexto y Alcance

```
[Admin/Manager] ──▶ Settings (tab Producto)
                       └── SettingsProduct (embebe)
                             └── SettingsProductCategories (UI) ──RTK──▶ /api/v1/settings/product/categories
```

**In-Scope**: UI de categorías de producto, validación cliente, filtros, paginación, diálogo, confirmación de borrado.
**Out-of-Scope**: backend de categorías (`settings` server + modelo `productCategories`), asignación de categorías a productos (módulo `products`), permisos (server-side).

---

## 4. Restricciones

| ID   | Restricción                                                                                                             |
| ---- | ----------------------------------------------------------------------------------------------------------------------- |
| C-01 | React 18 + Vite + Tailwind + shadcn/ui                                                                                  |
| C-02 | RTK Query (`SettingsProductCategoriesAPI.js`) como slice propio en el store                                             |
| C-03 | React Hook Form + Zod + react-i18next                                                                                   |
| C-04 | Permisos efectivos en servidor: `canViewCategory` (ADMIN/MANAGER/USER), `canCreate/Edit/DeleteCategory` (ADMIN/MANAGER) |
| C-05 | `code` ≤3 obligatorio; `description` ≤50 obligatoria (PATCH parcial en servidor)                                        |
| C-06 | Sin gating de permisos en frontend                                                                                      |

---

## 5. Stack Tecnológico

React, RTK Query, React Hook Form, Zod, react-i18next, shadcn/ui, TanStack Table, Vitest + Testing Library.

---

## 6. Arquitectura del Módulo

```
apps/client/src/modules/settingsProductCategories/
├── api/SettingsProductCategoriesAPI.js       # 4 endpoints RTK Query (tag 'SettingsProductCategories')
├── page/SettingsProductCategories.jsx
├── components/
│   ├── SettingsProductCategoriesDatatable.jsx (+ .ui.test + snapshot)
│   ├── SettingsProductCategoriesDialog.jsx
│   ├── SettingsProductCategoriesBasicInfo.jsx
│   ├── SettingsProductCategoriesFiltersForm.jsx
│   ├── SettingsProductsCategoryForm.jsx
│   └── index.js
└── utils/{schema.js, index.js}
```

Integración: `apps/client/src/modules/settings/components/SettingsProduct.jsx` renderiza `<SettingsProductCategories />`. Reducer/middleware registrados en `redux/store.js`.

---

## 7. Building Blocks — Server

**No aplica.** El módulo es solo cliente; el backend que consume es el de `settings` (`/api/v1/settings/product/categories`), documentado en [`settings.md`](settings.md) §7 y §10 (RBAC `can*Category`, Joi `SettingsProductCategory*`).

---

## 8. Building Blocks — Client

### RTK Query (`api/SettingsProductCategoriesAPI.js`)

Tag `SettingsProductCategories`.

- `getAllCategories(params)` → `GET /settings/product/categories`.
- `createCategory(data)` → `POST /settings/product/categories/`.
- `updateCategoryById({ id, data })` → `PATCH /settings/product/categories/:id`.
- `deleteCategoryById(id)` → `DELETE /settings/product/categories/:id`.

### Página y componentes

- **page/SettingsProductCategories.jsx**: página/sección con listado, filtros, diálogo y alertas.
- **SettingsProductCategoriesBasicInfo.jsx**: campos básicos del formulario (`code`, `description`).
- **SettingsProductsCategoryForm.jsx**: composición del formulario de categoría.
- **SettingsProductCategoriesDialog.jsx**: diálogo de alta/edición.
- **SettingsProductCategoriesFiltersForm.jsx**: filtros de listado.
- **SettingsProductCategoriesDatatable.jsx** (+ snapshot test): tabla de categorías.

### Validación cliente (`utils/schema.js`)

`SettingsProductCategoriesSchema` Zod: `description` min1, `code` min1 max3, `.passthrough()`.

---

## 9. Modelo de Datos

**No aplica** (sin persistencia propia). Modelo `productCategories` en backend; ver `docs/modules/settings.md` §9 y `docs/application-context.md`.

---

## 10. Contratos de API

**No aplica** como contrato propio. Consume los endpoints documentados en `settings.md` §10:
`GET/POST /api/v1/settings/product/categories`, `PATCH/DELETE /api/v1/settings/product/categories/:id`.

---

## 11. Validación

**No aplica en servidor** (propia del módulo). Validación cliente: Zod (`code` 1..3, `description` ≥1). La validación autoritativa es la Joi de `settings` en el servidor.

---

## 12. Seguridad

**Cliente:**

- Solo accesible autenticado a través de Settings (`/home/settings`).
- Sin gating por permiso en la UI; el servidor aplica RBAC (`canViewCategory`, `canCreateCategory`, `canEditCategory`, `canDeleteCategory`).
- Sin lógica sensible propia.

**Dependencias de seguridad (ver `settings.md` §12):** IDOR en `GET /settings/:id` y upserts, rate limiter general no registrado, bypass admin en `verifyRole`, errores Prisma sin mapear.

---

## 13. Bugs y Deuda Técnica (estado real)

### CRITICAL / HIGH

Ninguno identificado en el cliente.

### MEDIUM

- **M-1** `[design]` — Duplicación de UI de categorías: este módulo y `settings/components/SettingsProduct.jsx` coexisten; hoy `SettingsProduct` embebe este módulo, pero existe lógica/estructura redundante.
- **M-2** `[design]` — Sin gating de permisos en UI: USER puede ver la pestaña y los botones CRUD (el GET sí está permitido a USER; POST/PATCH/DELETE fallan con 403).
- **M-3** `[correctness]` — `SettingsProductCategoriesSchema` permite `description` de longitud ilimitada en cliente (servidor limita a 50) → error 400 tardío.

### LOW / NIT

- **LOW** — API con nombre de archivo en mayúsculas inconsistente (`SettingsProductCategoriesAPI.js`) frente a convención `camelCaseApi.js`.
- **LOW** — Sin tests del diálogo, filtros ni schema (solo datatable UI/snapshot).
- **LOW** — Ruta singular `page/` en lugar de `pages/`.
- **NIT** — `code`/`description` del backend `SettingsProductCategoryUpdateSchema` sin `.min(1)`; el cliente siempre envía campos.

### Reglas de negocio (invariantes)

| #   | Regla                                         | Cumple?                                |
| --- | --------------------------------------------- | -------------------------------------- |
| R1  | `code` 1..3 y `description` ≥1                | ✅ Zod; ❌ sin max 50 en cliente (M-3) |
| R2  | CRUD delega en `/settings/product/categories` | ✅                                     |
| R3  | Confirmación antes de borrar                  | ✅                                     |
| R4  | Acciones limitadas por permiso en UI          | ❌ sin gating (M-2)                    |

---

## 14. Cobertura y Tests

- **Client**: `SettingsProductCategoriesDatatable.ui.test.jsx` (+ snapshot). Sin tests de diálogo/schema/filtros.
- **Server**: `settings-service.unit.test.ts`, `settings-controller-patch.unit.test.ts` (categorías cubiertas en `settings`).
- **E2E**: sin spec propia.

---

## 15. Seguridad y Permisos (detalle)

**Cliente:** sesión autenticada vía Settings; sin comprobación de permisos en componentes. **Servidor:** RBAC en `settings` (`canViewCategory` ADMIN/MANAGER/USER; `canCreateCategory`/`canEditCategory`/`canDeleteCategory` ADMIN/MANAGER).

---

## 16. Glosario

| Término             | Definición                                           |
| ------------------- | ---------------------------------------------------- |
| **productCategory** | Categoría de producto (`code` ≤3, `description` ≤50) |
| **code**            | Código corto único de la categoría                   |

---

## 17. Apéndices

### Archivos

```
CLIENT: api/SettingsProductCategoriesAPI.js, page/SettingsProductCategories.jsx,
        components/{SettingsProductCategoriesDatatable,SettingsProductCategoriesDialog,
        SettingsProductCategoriesBasicInfo,SettingsProductCategoriesFiltersForm,
        SettingsProductsCategoryForm}.jsx, components/index.js,
        utils/{schema.js,index.js},
        components/SettingsProductCategoriesDatatable.ui.test.jsx (+ snapshot)
```

### Referencias

- `apps/client/src/modules/settings/components/SettingsProduct.jsx`
- `apps/client/src/redux/store.js`
- `docs/modules/settings.md`, `docs/modules/products.md`
