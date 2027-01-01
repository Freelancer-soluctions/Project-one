# Módulo: Settings (Configuración de Usuario) — Server + Client

> Documentación técnica **actualizada** del módulo **Settings**.
> arc42 / C4 / IEEE 1016 · End-to-end (frontend → backend).
> Backend: `apps/server/src/modules/settings/` (TypeScript). Client: `apps/client/src/modules/settings/`.
> **Estado real**: preferencias por usuario (idioma, opciones de visualización, `remindersEnabled`) y CRUD de categorías de producto (compartido con `settingsProductCategories`); **IDOR en lectura y upsert** (ver §13). Última revisión: 2026-12-28.

---

## 1. Metadatos

| Campo            | Valor                                                                         |
| ---------------- | ----------------------------------------------------------------------------- |
| **Módulo**       | `settings`                                                                    |
| **Estado real**  | Operativo con hallazgos de autorización en lectura/upsert                     |
| **Path Server**  | `apps/server/src/modules/settings/` (`.ts`)                                   |
| **Path Client**  | `apps/client/src/modules/settings/` (`.jsx`, `.js`)                           |
| **Base URL API** | `/api/v1/settings`                                                            |
| **Mounted at**   | `apps/server/src/routes/v1/index.ts:36` → `router.use('/settings', settings)` |

---

## 2. Introducción y Objetivos

**Preferencias por usuario** (`settings`): idioma (`es`/`en`), 8 banderas de visualización (`displayEvents`, `displayNotes`, `displayNews`, `displayProfile`, `displayLanguage`, `displayReports`, `displayPayroll`, `displayStock`) almacenadas como **columnas planas** booleanas, y `remindersEnabled` (opt-out de recordatorios de eventos, consumido por el scheduler).

Además, el módulo expone el **CRUD de categorías de producto** (`productCategories`: `code` ≤3, `description` ≤50), consumido por la UI `settingsProductCategories` y por productos.

**Funcionalidades previstas:**

- `GET /:id`: leer settings por ID (o por usuario, según `getSettingsById`).
- `POST /language/` y `POST /display/`: upsert de idioma / opciones de visualización.
- `PATCH /:id`: actualización parcial (idioma, displayOptions, `remindersEnabled`) con check de ownership (owner o ADMIN).
- `GET/POST/PATCH/DELETE /product/categories`: CRUD de categorías con filtros y paginación.

**Funcionalidades operativas hoy:** todas las anteriores; los endpoints `GET /:id`, `POST /language/`, `POST /display/` carecen de check de ownership/rol (H-1/H-2).

---

## 3. Contexto y Alcance

```
[Usuario autenticado] ──JWT──▶ settings ──▶ /api/v1/settings
[Admin/Manager] (categorías)        ├── 1:1 ──▶ users (userId; sin UNIQUE en BD)
                                    └── productCategories (catálogo)
```

**In-Scope**: preferencias por usuario (idioma, display, recordatorios), su expositor HTTP y el CRUD de categorías de producto.
**Out-of-Scope**: preferencias globales de aplicación, gestión de usuarios/roles (módulo `users`), configuración de empresa, UI de categorías (módulo cliente `settingsProductCategories`).

---

## 4. Restricciones

| ID   | Restricción                                                                                                |
| ---- | ---------------------------------------------------------------------------------------------------------- |
| C-01 | PostgreSQL + Prisma ORM                                                                                    |
| C-02 | Express + React + RTK Query                                                                                |
| C-03 | `verifyToken` en todo el router                                                                            |
| C-04 | Idioma ∈ {`es`,`en`}; displayOptions con 8 booleanos                                                       |
| C-05 | Categorías: `code` ≤3 req, `description` ≤50 req (PATCH parcial `.min(1)`)                                 |
| C-06 | Categorías: ADMIN/MANAGER + `canViewCategory`, `canCreateCategory`, `canEditCategory`, `canDeleteCategory` |
| C-07 | `PATCH /:id`: solo owner o ADMIN (check implementado en controller)                                        |
| C-08 | `userId` sin constraint UNIQUE en el modelo (posible duplicado por usuario)                                |

---

## 5. Stack Tecnológico

Express, Prisma, PostgreSQL, Joi, TypeScript estricto, React, RTK Query, Redux Toolkit slice (`settingsSlice`), react-i18next, shadcn/ui.

---

## 6. Arquitectura del Módulo

```
apps/server/src/modules/settings/
├── types.ts
├── dao.ts                                    # settings CRUD/upsert, productCategories CRUD
├── service.ts                                # normalización displayOptions → columnas planas, paginación
├── controller.ts                             # 8 handlers (incluye ownership check de PATCH)
├── routes.ts                                 # 8 rutas
├── schemas/settings.joi.ts
├── settings-controller-patch.unit.test.ts
├── settings-patch-display.unit.test.ts
└── settings-service.unit.test.ts

apps/client/src/modules/settings/
├── api/settingsAPI.js
├── pages/Settings.jsx
├── components/SettingsDisplay.jsx, SettingsLanguage.jsx (+ .ui.test), SettingsNotifications.jsx,
│             SettingsProduct.jsx (+ .ui.test), SettingsWsStatus.jsx (+ .ui.test)
├── hooks/{useActiveTab,useChangeLanguage,useDisplaySettings,useSaveDisplaySettings}.js (+ test)
└── slice/settingsSlice.js
```

---

## 7. Building Blocks — Server

### Router (routes.ts)

Middleware global: `router.use(verifyToken)`.

| Método | Ruta                      | Middlewares                                                                                                            | Handler                          |
| ------ | ------------------------- | ---------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| GET    | `/:id`                    | `validatePathParam`                                                                                                    | `getSettingsById`                |
| POST   | `/language/`              | `validateSchema(SettingsLanguage)`                                                                                     | `createOrUpdateSettingsLanguage` |
| POST   | `/display/`               | `validateSchema(SettingsDisplay)`                                                                                      | `createOrUpdateSettingsDisplay`  |
| GET    | `/product/categories`     | RBAC `{ADMIN,MANAGER,USER + canViewCategory}` → `validateQueryParams(SettingsProductCategoryFilters)`                  | `getAllProductCategories`        |
| POST   | `/product/categories`     | RBAC `{ADMIN,MANAGER + canCreateCategory}` → `validateSchema(SettingsProductCategoryCreate)`                           | `createProductCategory`          |
| PATCH  | `/product/categories/:id` | RBAC `{ADMIN,MANAGER + canEditCategory}` → `validatePathParam` → `validateSchema(SettingsProductCategoryUpdateSchema)` | `updateProductCategoryById`      |
| DELETE | `/product/categories/:id` | RBAC `{ADMIN,MANAGER + canDeleteCategory}` → `validatePathParam`                                                       | `deleteProductCategoryById`      |
| PATCH  | `/:id`                    | RBAC `{ADMIN,MANAGER,USER}` (sin permiso) → `validatePathParam` → `validateSchema(SettingsUpdate)`                     | `patchSettingsById`              |

### Controller (controller.ts)

- `createOrUpdateSettingsLanguage(req.body, req.userId)` → `200` (upsert por `id` del body o crea para `userId`).
- `createOrUpdateSettingsDisplay(req.body, req.userId)` → `200` (upsert).
- `getSettingsById(id)` → `200` settings (por ID).
- `getAllProductCategories(req.safeQuery)` → `200 { dataList, total }`.
- `createProductCategory(body)` → `201`.
- `updateProductCategoryById(id, body)` → `200`.
- `deleteProductCategoryById(id)` → `200`.
- `patchSettingsById(id, body, req.userId, req.userRole)`: busca registro (`getSettingsRecordById`) → 404 si no existe; **ownership**: si no ADMIN y `existing.userId !== requesterId` → 403; construye update con `language`, `displayOptions`, `remindersEnabled`; si vacío → 400; actualiza.

### Service (service.ts)

- `createOrUpdateSettingsLanguage({ language, id }, userId)`: `rowId = Number(id)`; si `id` → `{ updatedOn, language }`, si no → `{ language, createdOn }`; DAO upsert.
- `createOrUpdateSettingsDisplay({ id, displayOptions }, userId)`: normaliza `displayOptions` a columnas planas booleanas (`displayEvents`, ...); si `id` → update, si no → create; DAO.
- `getSettingsById(userId)` / `getSettingsRecordById(id)`: lectura.
- `getAllProductCategories({ description, code, page, limit })`: `getSafePagination`, DAO.
- `createProductCategory`: `{ code, description, createdOn }`; `updateProductCategoryById`: `{ ...data, updatedOn }`; `deleteProductCategoryById`.
- `patchSettingsById(settingsId, data)`: normaliza `displayOptions` (si viene) a columnas y actualiza.

### DAO (dao.ts)

- `createOrUpdateSettingsLanguage`: `settings.update` por id si existe fila/rowId, si no `settings.create` con `userSettingCreated connect userId`.
- `createOrUpdateSettingsDisplay`: equivalente con columnas display.
- `findSettingsById(id)`, `getSettingsById(...)` (lectura por id/usuario), `patchSettingsById` (update de columnas).
- `productCategories`: `findMany`+count, `create`, `update`, `delete` (físico).

### Validación Joi (schemas/settings.joi.ts)

```ts
SettingsLanguage:  id? int, language es|en req
SettingsDisplay:   id? int, displayOptions { displayEvents, displayNotes, displayNews, displayProfile,
                    displayLanguage, displayReports, displayPayroll, displayStock } (bool req c/u)
SettingsProductCategoryCreate: code ≤3 req, description ≤50 req
SettingsProductCategoryUpdateSchema: code?/description? min1 ≤max (sin .min(1))
SettingsProductCategoryFilters: description? ≤50 allow '', code? ≤3 allow '', limit 1..100, page 1..1000
SettingsUpdate:    language? es|en, remindersEnabled? bool, displayOptions? (8 bools opcionales)
```

---

## 8. Building Blocks — Client

### RTK Query (api/settingsAPI.js)

Endpoints de settings por usuario (lectura por id/usuario, `POST /settings/language/`, `POST /settings/display/`, `PATCH /settings/:id`) y de categorías de producto (`/settings/product/categories`). El slice `settingsSlice.js` guarda preferencias de UI (idioma, display) en el store.

### Página y componentes

- **pages/Settings.jsx**: pestañas de configuración (hook `useActiveTab`): idioma, visualización, notificaciones, producto, estado WS.
- **SettingsLanguage.jsx** (+ test UI): selector de idioma; `useChangeLanguage`.
- **SettingsDisplay.jsx**: toggles de las 8 secciones; `useDisplaySettings`/`useSaveDisplaySettings`.
- **SettingsNotifications.jsx**: `remindersEnabled` (recordatorios de eventos).
- **SettingsProduct.jsx** (+ test UI): gestión de categorías de producto (alta/edición/borrado).
- **SettingsWsStatus.jsx** (+ test UI): estado de la conexión WebSocket/SSE.

### Hooks / slice

`useActiveTab` (+ test), `useChangeLanguage`, `useDisplaySettings`, `useSaveDisplaySettings`, `settingsSlice`.

---

## 9. Modelo de Datos

### `settings` (schema.prisma:243-258)

| Columna            | Tipo      | Constraints / default      |
| ------------------ | --------- | -------------------------- |
| `id`               | Int       | PK autoincrement           |
| `displayEvents`    | Boolean?  | default false              |
| `displayNotes`     | Boolean?  | default false              |
| `displayNews`      | Boolean?  | default false              |
| `displayProfile`   | Boolean?  | default false              |
| `displayLanguage`  | Boolean?  | default false              |
| `displayReports`   | Boolean?  | default false              |
| `displayPayroll`   | Boolean?  | default false              |
| `displayStock`     | Boolean?  | default false              |
| `language`         | String?   | VarChar(2)                 |
| `remindersEnabled` | Boolean?  | default true               |
| `userId`           | Int       | FK → users.id (sin UNIQUE) |
| `createdOn`        | DateTime  | default now()              |
| `updatedOn`        | DateTime? |                            |

### `productCategories` (usada por settings y settingsProductCategories)

Modelo de categorías de producto: `id`, `code` (≤3), `description` (≤50), `createdOn`, `updatedOn`; referenciada por productos. (Ver `apps/server/prisma/schema.prisma` y `docs/modules/settingsProductCategories.md`.)

### Relaciones

`settings` N:1 `users` (`userSettingCreated`). No hay relación 1:1 forzada ni UNIQUE de `userId`.

---

## 10. Contratos de API

Base `/api/v1` · Auth Bearer · CSRF en mutaciones.

### `GET /settings/:id`

`200` → settings del registro · `400` path inválido · `401` · (sin ownership: devuelve settings de cualquier usuario si se conoce el id).

### `POST /settings/language/`

Body `{ id?, language: 'es'|'en' }`. Upsert (actualiza por `id` si viene; si no crea para `req.userId`). `200` · `400` · `401`.

### `POST /settings/display/`

Body `{ id?, displayOptions: {8 bools} }`. Upsert. `200` · `400` · `401`.

### `PATCH /settings/:id`

Body `{ language?, remindersEnabled?, displayOptions? }` (parcial). `200` · `400` (body vacío) · `401` · `403` (no owner ni ADMIN) · `404`.

### `GET /settings/product/categories`

RBAC roles ADMIN/MANAGER/USER + `canViewCategory`. Query `description?`, `code?`, `page?`, `limit?`.
`200` → `{ dataList, total }`.

### `POST /settings/product/categories`

ADMIN/MANAGER + `canCreateCategory`. Body `{ code, description }`. `201` · `400` · `403`.

### `PATCH /settings/product/categories/:id`

ADMIN/MANAGER + `canEditCategory`. Body parcial. `200` · `400` · `403` · `404`/`500`.

### `DELETE /settings/product/categories/:id`

ADMIN/MANAGER + `canDeleteCategory`. `200` · `403` · `404`/`500`.

---

## 11. Validación

### Joi (Server) — `schemas/settings.joi.ts`

`allowUnknown:false`; `displayOptions` con los 8 booleanos obligatorios en POST; `SettingsUpdate` todos opcionales; `SettingsProductCategoryUpdateSchema` sin `.min(1)` global (por campo sí min1).

### Zod / Formularios (Client)

Los formularios de idioma/display/notificaciones usan react-hook-form + validaciones de UI; el email no aplica. El `settingsSlice` sincroniza preferencias con i18n.

**Mismatch conocido (M-1):** el cliente puede llamar `POST /language/` o `POST /display/` con `id` de settings; el servidor no verifica que el `id` pertenezca al usuario (H-2).

---

## 12. Seguridad

**Limpio (verificado):**

- Auth: `router.use(verifyToken)` en todo el router.
- Authz de categorías: RBAC por permiso (`canViewCategory`, etc.).
- `PATCH /:id`: ownership check (owner o ADMIN) implementado y testeado.
- Joi estricto en enums y longitudes; normalización de `displayOptions` a columnas planas (evita `displayOptions` como campo inexistente).
- Path params validados.

**Hallazgos:**

- **[HIGH] A01 (IDOR lectura)** — `GET /settings/:id` no comprueba ownership: cualquier usuario autenticado puede leer las preferencias de otro usuario (idioma, display, `remindersEnabled`) conociendo el ID. Ver H-1.
- **[HIGH] A01 (IDOR escritura)** — `POST /settings/language/` y `POST /settings/display/` aceptan `id` en el body y hacen `update` por `rowId` sin verificar que la fila pertenezca a `req.userId`: cualquier usuario autenticado puede modificar las preferencias de otro. Ver H-2.
- **[MEDIUM] A04** — `POST /language/`, `POST /display/`, `GET /:id` y `PATCH /:id` no tienen permiso específico (solo rol). `PATCH /:id` permite a USER y MANAGER (con ownership); aceptable.
- **[MEDIUM] A04** — rate limiter general no registrado.
- **[LOW] A01** — bypass admin en `verifyRole.ts` por `isAdmin`/`roleId===1`/`jwtId===1`.
- **[LOW] A01** — `DELETE` físico de categorías sin auditoría; P2025/P2003 no mapeados.

---

## 13. Bugs y Deuda Técnica (estado real)

### CRITICAL / HIGH

**H-1 — IDOR de lectura en `GET /settings/:id`** `[security]`
`routes.ts:74` solo valida path y autenticación; `controller.getSettingsById` llama al service sin comparar `req.userId` con `userId` del registro (ni comprobar rol ADMIN). Fix: añadir check owner/ADMIN (o derivar el id de `req.userId` sin parámetro) y test de integración.

**H-2 — IDOR de escritura en upsert `POST /language/` y `POST /display/`** `[security]`
`SettingsLanguage`/`SettingsDisplay` aceptan `id` opcional; el service usa `Number(id)` como `rowId` y actualiza esa fila. Un usuario puede pasar el `id` de las settings de otro y sobrescribir `language`/`displayOptions`. Fix: ignorar `id` del body y resolver siempre la fila por `req.userId` (o validar ownership como en PATCH), idealmente con `upsert` por `userId` y `@@unique([userId])`.

### MEDIUM

- **M-1** `[domain:invariant]` — `settings.userId` sin UNIQUE: dos peticiones concurrentes de creación pueden duplicar filas de settings para el mismo usuario; `getSettingsById`/`getFirst` es ambiguo. Fix: añadir `@@unique([userId])` + migración.
- **M-2** `[correctness]` — `createOrUpdateSettingsLanguage`: usa `id ? ... : ...` (truthy), mientras display usa `rowId ? ...`; inconsistente si `id=0` o string; usar normalización uniforme.
- **M-3** `[correctness]` — `SettingsProductCategoryUpdateSchema` sin `.min(1)`: PATCH vacío actualiza `updatedOn`.
- **M-4** `[design]` — Categorías de producto conviven en `settings` (modelo/rutas) y tienen módulo cliente propio (`settingsProductCategories`) además de `SettingsProduct.jsx`; riesgo de duplicación de UI/lógica.
- **M-5** `[correctness]` — `POST /language/` y `/display/` con `id` inexistente: Prisma update falla (P2025) → 500 no mapeado.

### LOW / NIT

- **LOW** — `service.ts`: guard `take <= 0` inalcanzable.
- **LOW** — `SettingsProductCategoryFiltersPartial`/`SettingsProductCategoryCreatePartial`/`SettingsLanguagePartial`/`SettingsDisplayPartial` definidos sin uso.
- **LOW** — `PATCH /:id` devuelve 400 con body `{ error: true, message }` (distinto formato del errorHandler estándar).
- **LOW** — `remindersEnabled` nullable en BD y opcional en Joi; el scheduler trata `true` como único habilitado (opt-out explícito).
- **NIT** — `SettingsProduct.jsx` vs módulo `settingsProductCategories` (UI duplicada).

### Reglas de negocio (invariantes)

| #   | Regla                                                        | Cumple?                  |
| --- | ------------------------------------------------------------ | ------------------------ |
| R1  | Idioma ∈ {es,en}                                             | ✅ Joi                   |
| R2  | 8 banderas de display booleanas                              | ✅ Joi + columnas planas |
| R3  | `remindersEnabled=false` excluye al usuario de recordatorios | ✅ scheduler             |
| R4  | `PATCH /:id` solo owner o ADMIN                              | ✅ controller + tests    |
| R5  | Cada usuario tiene una sola fila de settings                 | ❌ sin UNIQUE (M-1)      |
| R6  | Leer/modificar settings requiere ser el dueño (o ADMIN)      | ❌ H-1/H-2               |
| R7  | Categorías: CRUD con permisos `can*Category`                 | ✅ RBAC                  |
| R8  | Categoría: `code` ≤3, `description` ≤50                      | ✅ Joi + BD              |
| R9  | Categorías con productos no se pueden borrar                 | ✅ FK (error no mapeado) |
| R10 | Borrado con trazabilidad                                     | ❌ delete físico         |

---

## 14. Cobertura y Tests

- **Server**: `settings-controller-patch.unit.test.ts` (ownership/403/404/400), `settings-patch-display.unit.test.ts`, `settings-service.unit.test.ts`; propiedades `tests/unit/properties/settings-patch.properties.unit.test.ts`.
- **Client**: `SettingsLanguage.ui.test.jsx`, `SettingsProduct.ui.test.jsx`, `SettingsWsStatus.ui.test.jsx`, `useActiveTab.unit.test.jsx`.
- **E2E**: sin spec propia.

---

## 15. Seguridad y Permisos (detalle)

- `/language/`, `/display/`, `GET /:id`, `PATCH /:id`: solo `verifyToken` + rol permitido (ADMIN/MANAGER/USER en PATCH; lectura/upserts sin RBAC explícito). `PATCH /:id` implementa ownership (owner o ADMIN).
- Categorías: `canViewCategory` (ADMIN/MANAGER/USER), `canCreateCategory`, `canEditCategory`, `canDeleteCategory` (ADMIN/MANAGER).
- `verifyRole`: ADMIN bypass; fail-closed por rol/permiso.

---

## 16. Glosario

| Término               | Definición                                                    |
| --------------------- | ------------------------------------------------------------- |
| **displayOptions**    | Conjunto de 8 banderas booleanas de visibilidad de secciones  |
| **remindersEnabled**  | Preferencia del usuario para recibir recordatorios de eventos |
| **productCategories** | Catálogo de categorías de producto (`code`, `description`)    |
| **upsert**            | Crear si no existe fila de settings; actualizar si existe     |

---

## 17. Apéndices

### Archivos

```
SERVER: types.ts, dao.ts, service.ts, controller.ts, routes.ts,
        schemas/settings.joi.ts + 3 unit tests (+ property test)
CLIENT: api/settingsAPI.js, pages/Settings.jsx,
        components/{SettingsDisplay,SettingsLanguage,SettingsNotifications,SettingsProduct,SettingsWsStatus}.jsx,
        hooks/{useActiveTab,useChangeLanguage,useDisplaySettings,useSaveDisplaySettings}.js,
        slice/settingsSlice.js + tests
```

### Middleware Stack (global, app.ts)

`helmet` → `permissions-policy` → `express.urlencoded` → `express.json` → `cookieParser` → `cors` → `telemetry` → `csrfConditional` en `/api/v1` → rutas → 404 → `sentry` → `errorHandler`. Router de settings: `verifyToken` global + RBAC/Joi por ruta (ownership en PATCH).

### Referencias

- `docs/application-context.md` §4, §8
- `apps/server/prisma/schema.prisma:243-258`
- `apps/server/src/modules/settings/`, `docs/modules/settingsProductCategories.md`
- `apps/server/src/scheduler/reminderWorker.ts` (consume `settings.remindersEnabled`)
