# Módulo: Providers (Proveedores) — Server + Client

> Documentación técnica **actualizada** del módulo **Providers**.
> arc42 / C4 / IEEE 1016 · End-to-end (frontend → backend).
> Backend: `apps/server/src/modules/providers/` (TypeScript). Client: `apps/client/src/modules/providers/`.
> **Estado real**: CRUD y catálogo operativos; borrado con FKs y validación del cliente mínima (ver §13). Última revisión: 2026-12-28.

---

## 1. Metadatos

| Campo            | Valor                                                                           |
| ---------------- | ------------------------------------------------------------------------------- |
| **Módulo**       | `providers` (modelo Prisma `productProviders`)                                  |
| **Estado real**  | Operativo con hallazgos menores                                                 |
| **Path Server**  | `apps/server/src/modules/providers/` (`.ts`)                                    |
| **Path Client**  | `apps/client/src/modules/providers/` (`.jsx`, `.js`)                            |
| **Base URL API** | `/api/v1/providers`                                                             |
| **Mounted at**   | `apps/server/src/routes/v1/index.ts:38` → `router.use('/providers', providers)` |

---

## 2. Introducción y Objetivos

Catálogo de **proveedores** (`productProviders`): código único (≤3), nombre único, estado activo/inactivo y datos de contacto (nombre, email, teléfono, dirección). Se usa en productos (proveedor y ofertas multíproveedor), compras y pedidos a proveedor.

**Funcionalidades previstas:**

- Listado paginado con filtros `name` (≤80) y `status` (boolean).
- Catálogo completo para selects (`GET /providers/providerFilters`).
- Alta, edición parcial y borrado.
- Auditoría de autor (`createdBy/createdOn`, `updatedBy/updatedOn`).

**Funcionalidades operativas hoy:** todas, con validación de unicidad delegada en BD (errores no mapeados) y borrado físico bloqueado por FKs.

---

## 3. Contexto y Alcance

```
[Admin/Manager/User] ──JWT+CSRF──▶ providers ──▶ /api/v1/providers
                                       ├── N:1 ──▶ users (createdBy/updatedBy)
                                       ├── 1:N ──▶ products (productProviderId)
                                       ├── 1:N ──▶ productProviderOffer
                                       ├── 1:N ──▶ purchase (providerId)
                                       ├── 1:N ──▶ providerOrder (supplierId)
                                       └── 1:N ──▶ expenses (providerId)
```

**In-Scope**: CRUD de proveedores, catálogo de filtros, auditoría de autor, RBAC.
**Out-of-Scope**: contactos múltiples, evaluación de proveedores, condiciones comerciales por proveedor (viven en `productProviderOffer`).

---

## 4. Restricciones

| ID   | Restricción                                                                             |
| ---- | --------------------------------------------------------------------------------------- |
| C-01 | PostgreSQL + Prisma ORM (listado con `$queryRaw`)                                       |
| C-02 | Express + React + RTK Query                                                             |
| C-03 | `verifyToken` en todo el router                                                         |
| C-04 | Roles: ADMIN, MANAGER, USER en GET; **ADMIN/MANAGER** en mutaciones                     |
| C-05 | Permisos `canViewProvider`, `canCreateProvider`, `canEditProvider`, `canDeleteProvider` |
| C-06 | `code` UNIQUE ≤3, `name` UNIQUE ≤100; contacto ≤60/80/15 y address ≤120                 |
| C-07 | `status` booleano (activo/inactivo)                                                     |
| C-08 | Paginación con `getSafePagination` (cap 100)                                            |

---

## 5. Stack Tecnológico

Express, Prisma (`$queryRaw`, `findMany`, `create`, `update`, `delete`), PostgreSQL, Joi, React, RTK Query, React Hook Form + Zod, react-i18next, shadcn/ui.

---

## 6. Arquitectura del Módulo

```
apps/server/src/modules/providers/
├── types.ts                 # ProviderRecord (= productProviders), ProviderListItem, inputs, filtros
├── dao.ts                   # listado raw + count, filters, create/update/delete
├── service.ts               # paginación, createdOn/updatedOn, createdBy/updatedBy
├── controller.ts            # 5 handlers
├── routes.ts                # 5 rutas + RBAC + Joi
└── schemas/providers.joi.ts # ProvidersFilters, Providers, ProvidersUpdateSchema

apps/client/src/modules/providers/
├── api/providersAPI.js      # 5 endpoints RTK Query (tag 'Providers')
├── pages/Providers.jsx      # 320 LOC
├── components/ProvidersDatatable.jsx, ProvidersDialog.jsx (485 LOC), ProvidersFiltersForm.jsx
└── utils/schema.js, utils/enums.js
```

---

## 7. Building Blocks — Server

### Router (routes.ts)

Middleware global: `router.use(verifyToken)`.

| Método | Ruta               | Middlewares                                                                                              | Handler                  |
| ------ | ------------------ | -------------------------------------------------------------------------------------------------------- | ------------------------ |
| GET    | `/`                | RBAC `{ADMIN,MANAGER,USER + canViewProvider}` → `validateQueryParams(ProvidersFilters)`                  | `getAllProviders`        |
| GET    | `/providerFilters` | RBAC `{ADMIN,MANAGER,USER + canViewProvider}`                                                            | `getAllProvidersFilters` |
| POST   | `/`                | RBAC `{ADMIN,MANAGER + canCreateProvider}` → `validateSchema(Providers)`                                 | `createProvider`         |
| PATCH  | `/:id`             | RBAC `{ADMIN,MANAGER + canEditProvider}` → `validatePathParam` → `validateSchema(ProvidersUpdateSchema)` | `patchProviderById`      |
| DELETE | `/:id`             | RBAC `{ADMIN,MANAGER + canDeleteProvider}` → `validatePathParam`                                         | `deleteProviderById`     |

### Controller (controller.ts)

- `getAllProviders(req.safeQuery)` → `200 { dataList, total }`.
- `getAllProvidersFilters()` → `200` lista completa.
- `createProvider(req.body + createdBy: req.userId)` → `201` proveedor creado.
- `patchProviderById(id, req.body + updatedBy: req.userId)` → `200`.
- `deleteProviderById(id)` → `200` (eliminado/mensaje).

### Service (service.ts)

- `getAllProviders({ name, status, page, limit })`: `getSafePagination`, DAO con `take/skip`.
- `getAllProvidersFilters()`: DAO.
- `createProvider(data)`: añade `createdOn = new Date()`, `createdBy`; DAO create.
- `updateById(id, data)`: añade `updatedOn = new Date()`, `updatedBy`; DAO update.
- `deleteById(id)`: DAO delete.

### DAO (dao.ts)

- `getAllProviders`: `$queryRaw` con joins a `users` (creador/editor) y filtros; `count` separado con Prisma `where`; orden/paginación.
- `getAllProvidersFilters`: `productProviders.findMany()`.
- `createProvider`: `productProviders.create` con `userProvidersCreated.connect`.
- `updateRow`: `productProviders.update` con campos dinámicos parciales (`code`/`name` si vienen, `status`, contacto, `address`, `updatedOn`, `userProvidersUpdated.connect`).
- `deleteRow`: `prismaService.deleteRow('productProviders', where)` (delete físico).

### Tipos (types.ts)

`ProviderRecord` (alias Prisma `productProviders`), `ProviderListItem` (+ nombres de usuarios), `ProvidersListFilters`, `ProvidersQuery`, `ProvidersPage`, `ProviderCreateData`, `ProviderUpdateData`, `ProviderInput`.

### Validación Joi (schemas/providers.joi.ts)

```ts
ProvidersFilters:        name (1..80 allow ''), status (boolean allow null),
                         limit (1..100), page (1..1000)
Providers:               code (≤3 req), name (≤100 req), status (boolean req),
                         contactName (≤60), contactEmail (≤80), contactPhone (≤15), address (≤120)
ProvidersUpdateSchema:   parcial + .min(1)
```

---

## 8. Building Blocks - Client

### RTK Query (api/providersAPI.js)

Tag `Providers`. Endpoints: `getAllProviders` (`GET /providers` params), `getAllProvidersFilters` (`GET /providers/providerFilters`), `createProvider` (`POST /providers/`), `updateProviderById` (`PATCH /providers/:id`), `deleteProviderById` (`DELETE /providers/:id`).

### Página y componentes

- **pages/Providers.jsx** (320 LOC): listado paginado, filtros, diálogo, alertas.
- **ProvidersDatatable.jsx** (72 LOC): tabla de proveedores.
- **ProvidersDialog.jsx** (485 LOC): formulario con `code`, `name`, `status`, contacto y dirección.
- **ProvidersFiltersForm.jsx** (186 LOC): filtros `name` y `status` (catálogo `dataStatus`: true/false).

### Utils

- `schema.js`: `ProvidersDialogSchema` Zod (`name` min1, `status` boolean, `.passthrough()`).
- `enums.js`: `ProvidersCodes` (C01..C09) y `dataStatus` (`true: ACTIVE`, `false: INACTIVE`).

---

## 9. Modelo de Datos

### `productProviders` (schema.prisma:420-441)

| Columna        | Tipo      | Constraints / default |
| -------------- | --------- | --------------------- |
| `id`           | Int       | PK autoincrement      |
| `code`         | String    | UNIQUE VarChar(3)     |
| `name`         | String    | UNIQUE VarChar(100)   |
| `status`       | Boolean   | default true          |
| `contactName`  | String?   | VarChar(60)           |
| `contactEmail` | String?   | UNIQUE VarChar(80)    |
| `contactPhone` | String?   | VarChar(15)           |
| `address`      | String?   | VarChar(120)          |
| `createdBy`    | Int       | FK → users.id         |
| `createdOn`    | DateTime  | Timestamp(3)          |
| `updatedBy`    | Int?      | FK → users.id         |
| `updatedOn`    | DateTime? | Timestamp(3)          |

**No existe modelo `providers`**: el catálogo de proveedores es `productProviders`.

### Relaciones

`productProviders` 1:N `products` (`productProviders`), 1:N `productProviderOffer`, 1:N `purchase` (`purchaseProvider`), 1:N `providerOrder` (`providerOrder`), 1:N `expenses` (`expenseProvider`); N:1 `users` (`userProvidersCreated`/`Updated`). Borrar un proveedor referenciado falla por FK.

---

## 10. Contratos de API

Base `/api/v1` · Auth Bearer · CSRF en mutaciones.

### `GET /providers`

Query (whitelist): `name?` (1..80), `status?` (boolean o null), `limit?` 1..100, `page?` 1..1000.
`200` → `{ dataList: [proveedor + userProvidersCreatedName + userProvidersUpdatedName], total }` · `400` · `401` · `403`.

### `GET /providers/providerFilters`

`200` → `[productProviders]` completo.

### `POST /providers`

Body `{ code, name, status, contactName?, contactEmail?, contactPhone?, address? }`.
`201` → proveedor creado · `400` · `401` · `403` · `409` (code/name/contactEmail duplicados — no mapeado).

### `PATCH /providers/:id`

Path numérico. Body parcial (`.min(1)`). `200` → actualizado · `400` · `401` · `403` · `404`.

### `DELETE /providers/:id`

`200` → eliminado · `401` · `403` · `404` · error FK si tiene productos/compras/pedidos/gastos.

---

## 11. Validación

### Joi (Server) — `schemas/providers.joi.ts`

Como en §7; `allowUnknown:false`. `Providers` exige `status` booleano y `code`/`name`; no exige `.min(1)` en `code` (un `''` pasa Joi pero puede fallar/colisionar en BD). `contactEmail` sin formato email (solo max 80).

### Zod (Client) — `utils/schema.js`

`ProvidersDialogSchema`: solo `name` min1 y `status` boolean; `.passthrough()`. No valida `code`, longitudes ni email.

**Mismatch conocido:** el cliente no exige `code` (el servidor sí lo requiere) y no valida longitudes/email → errores 400 aparecen solo al guardar.

---

## 12. Seguridad

**Limpio (verificado):**

- Auth: `router.use(verifyToken)`.
- Authz: RBAC por endpoint; mutaciones solo ADMIN/MANAGER; GET también USER; fail-closed.
- SQL: `$queryRaw` con `Prisma.sql` parametrizado (bindings, sin concatenación).
- Path param validado (`validatePathParam`).
- `createdBy`/`updatedBy` desde JWT (`req.userId`).
- Paginación acotada en service.

**Hallazgos:**

- **[LOW] A01** — borrado físico sin log; errores de FK/unicidad no mapeados a 409.
- **[LOW] A03** — `contactEmail` sin validación de formato en Joi (solo longitud) y UNIQUE en BD.
- **[LOW] A01** — bypass admin en `verifyRole.ts` por `isAdmin`/`roleId===1`/`jwtId===1`.
- **[MEDIUM] A04** — rate limiter general no registrado.

---

## 13. Bugs y Deuda Técnica (estado real)

### CRITICAL / HIGH

Ninguno identificado.

### MEDIUM

- **M-1** `[correctness]` — `code`/`name`/`contactEmail` UNIQUE: colisiones Prisma P2002 no mapeadas a `409` con mensaje claro en create/update.
- **M-2** `[correctness]` — `DELETE /providers/:id` con productos/ofertas/compras/pedidos/gastos: `P2003` no mapeado a 409. Fix: comprobar dependencias o mapear error.
- **M-3** `[correctness]` — `updateRow` del DAO envía `status`, `contactName`, `contactEmail`, `contactPhone`, `address` siempre (aunque sean `undefined`); Prisma ignora `undefined`, pero si el cliente envía `null` limpia el campo sin distinguir "no enviado" de "vaciar". Además `userProvidersUpdated.connect` asume `updatedBy` siempre presente.
- **M-4** `[design]` — Cliente: `ProvidersDialogSchema` no valida `code` (obligatorio en server) ni longitudes; UX de error deficiente.
- **M-5** `[domain:audit]` — borrado físico sin trazabilidad.

### LOW / NIT

- **LOW** — `ProvidersFilters`: `name` max 80 mientras el modelo permite 100 para `name` (filtro más estricto que el dato).
- **LOW** — `ProvidersFilters.status` accepta `null`; el service/DAO deben tratar `null` como "sin filtro" (verificar conversión a boolean en DAO).
- **LOW** — `Providers` Joi: `contactEmail` sin `.email()`.
- **NIT** — `providersAPI.js`: comentarios "tag 'Notes'".
- **NIT** — `enums.js` cliente define `ProvidersCodes` C01..C09 fijo; el código es libre en BD.
- **NIT** — `dao.ts`: listado SQL vs `count` duplican filtros (riesgo de drift).

### Reglas de negocio (invariantes)

| #   | Regla                                  | Cumple?                               |
| --- | -------------------------------------- | ------------------------------------- |
| R1  | `code` único (≤3)                      | ✅ UNIQUE BD (sin mapeo 409)          |
| R2  | `name` único (≤100)                    | ✅ UNIQUE BD (sin mapeo 409)          |
| R3  | `status` booleano obligatorio          | ✅ Joi + default BD                   |
| R4  | Longitudes de contacto/dirección       | ✅ Joi; ❌ Zod cliente                |
| R5  | `createdBy`/`updatedBy` del token      | ✅ controller/service                 |
| R6  | `createdOn`/`updatedOn` automáticos    | ✅ service                            |
| R7  | Paginación acotada                     | ✅ `getSafePagination`                |
| R8  | No se borra proveedor con dependencias | ⚠️ FK bloquea; error no mapeado (M-2) |
| R9  | Borrado con trazabilidad               | ❌ delete físico (M-5)                |

---

## 14. Cobertura y Tests

- **Server**: sin tests propios de `providers`; cobertura indirecta con `tests/integration/products/product-multi-provider-offers.integration.test.ts` (proveedores/ofertas).
- **Client**: `ProvidersDatatable.ui.test.jsx` (+ snapshot). Sin tests de `ProvidersDialog`, `ProvidersFiltersForm`, `schema`.
- **E2E**: sin spec propia.

---

## 15. Seguridad y Permisos (detalle)

Permisos seedeados: `canViewProvider`, `canCreateProvider`, `canEditProvider`, `canDeleteProvider`. Roles: `ADMIN`, `MANAGER`, `USER` en GET; `ADMIN`, `MANAGER` en POST/PATCH/DELETE. `verifyRole`: ADMIN bypass; no-admin requiere rol + permiso (fail-closed). Sin gating de permisos en frontend.

---

## 16. Glosario

| Término              | Definición                                                    |
| -------------------- | ------------------------------------------------------------- |
| **productProviders** | Tabla/modelo Prisma del catálogo de proveedores               |
| **Oferta**           | `productProviderOffer` ligada a un proveedor (ver `products`) |
| **providerFilters**  | Endpoint de catálogo completo para selects del cliente        |
| **status**           | Boolean activo/inactivo del proveedor                         |
| **code**             | Código corto único (≤3)                                       |

---

## 17. Apéndices

### Archivos (LOC)

```
SERVER: types.ts, dao.ts, service.ts, controller.ts, routes.ts,
        schemas/providers.joi.ts
CLIENT: api/providersAPI.js (66), pages/Providers.jsx (320),
        ProvidersDatatable.jsx (72), ProvidersDialog.jsx (485),
        ProvidersFiltersForm.jsx (186), utils/schema.js (13), utils/enums.js (16)
```

### Middleware Stack (global, app.ts)

`helmet` → `permissions-policy` → `express.urlencoded` → `express.json` → `cookieParser` → `cors` → `telemetry` → `csrfConditional` en `/api/v1` → rutas → 404 → `sentry` → `errorHandler`. Router de providers: `verifyToken` global + RBAC/Joi por ruta.

### Referencias

- `docs/application-context.md` §4, §8
- `apps/server/prisma/schema.prisma:420-441`
- `apps/server/src/modules/products/` (ofertas/proveedor de producto)
- `apps/server/src/modules/purchase/`, `apps/server/src/modules/providerOrder/`
