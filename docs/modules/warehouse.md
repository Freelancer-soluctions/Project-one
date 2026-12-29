# Módulo: Warehouse (Almacenes) — Server + Client

> Documentación técnica **actualizada** del módulo **Warehouse**.
> arc42 / C4 / IEEE 1016 · End-to-end (frontend → backend).
> Backend: `apps/server/src/modules/warehouse/` (TypeScript). Client: `apps/client/src/modules/warehouse/`.
> **Estado real**: CRUD operativo; paginación ignorada por el controller y borrado con riesgo de FK (ver §13). Última revisión: 2026-12-28.

---

## 1. Metadatos

| Campo            | Valor                                                                           |
| ---------------- | ------------------------------------------------------------------------------- |
| **Módulo**       | `warehouse`                                                                     |
| **Estado real**  | Operativo; paginación no aplicada extremo a extremo                             |
| **Path Server**  | `apps/server/src/modules/warehouse/` (`.ts`)                                    |
| **Path Client**  | `apps/client/src/modules/warehouse/` (`.jsx`, `.js`)                            |
| **Base URL API** | `/api/v1/warehouse`                                                             |
| **Mounted at**   | `apps/server/src/routes/v1/index.ts:40` → `router.use('/warehouse', warehouse)` |

---

## 2. Introducción y Objetivos

Gestión de **almacenes**: nombre, descripción, dirección y estado operativo (`ACTIVE`, `INACTIVE`, `MAINTENANCE`). Los almacenes se vinculan a `stock` e `inventoryMovement`.

**Funcionalidades previstas:**

- Listado paginado con filtros `name` (contains insensitive) y `status`.
- Catálogo completo para filtros del cliente (`GET /warehouse/warehouseFilters`).
- Alta, edición parcial y borrado.
- Estados operativos: `ACTIVE`, `INACTIVE`, `MAINTENANCE`.

**Funcionalidades operativas hoy:** las anteriores. El controller no pasa `page`/`limit` al service (siempre página 1, límite por defecto 20). Alta/edición devuelven solo mensaje, no el registro.

---

## 3. Contexto y Alcance

```
[Admin/Manager/User] ──JWT+CSRF──▶ warehouse ──▶ /api/v1/warehouse
                                        ├── 1:N ──▶ stock (warehouseId)
                                        └── 1:N ──▶ inventoryMovement (warehouseId)
```

**In-Scope**: CRUD de almacenes, filtros, estados, RBAC.
**Out-of-Scope**: stock, movimientos, transferencias entre almacenes, geolocalización.

---

## 4. Restricciones

| ID   | Restricción                                                       |
| ---- | ----------------------------------------------------------------- |
| C-01 | PostgreSQL + Prisma ORM                                           |
| C-02 | Express + React + RTK Query                                       |
| C-03 | `verifyToken` en todo el router                                   |
| C-04 | Roles permitidos: ADMIN, MANAGER, USER + permisos `can*Warehouse` |
| C-05 | `name` ≤50 obligatorio; `description`/`address` ≤120 opcionales   |
| C-06 | `status` enum `warehouseStatus` (ACTIVE/INACTIVE/MAINTENANCE)     |
| C-07 | Paginación con `getSafePagination` (cap 100)                      |

---

## 5. Stack Tecnológico

Express, Prisma, PostgreSQL, Joi, React, RTK Query, React Hook Form + Zod, react-i18next, shadcn/ui.

---

## 6. Arquitectura del Módulo

```
apps/server/src/modules/warehouse/
├── types.ts                    # WarehouseRecord, queries, input, create/patch data
├── dao.ts                      # getAllWarehouses + count, filters, create, delete, patch
├── service.ts                  # paginación, createdOn/updatedOn
├── controller.ts               # 5 handlers
├── routes.ts                   # 5 rutas + RBAC + Joi
└── schemas/warehouse.joi.ts    # filters, create, update

apps/client/src/modules/warehouse/
├── api/warehouseAPI.js         # endpoints RTK Query (tag 'Warehouse')
├── pages/Warehouse.jsx
├── components/WarehouseDatatable.jsx, WarehouseDialog.jsx, WarehouseFiltersForm.jsx
└── utils/schema.js, utils/enums.js
```

---

## 7. Building Blocks — Server

### Router (routes.ts)

Middleware global: `router.use(verifyToken)`. Todos los endpoints exigen roles `ADMIN`/`MANAGER`/`USER` + permiso correspondiente.

| Método | Ruta                | Middlewares                                                                             | Handler                   |
| ------ | ------------------- | --------------------------------------------------------------------------------------- | ------------------------- |
| GET    | `/`                 | RBAC `canViewWarehouse` → `validateQueryParams(warehouseFiltersSchema)`                 | `getAllWarehouses`        |
| GET    | `/warehouseFilters` | RBAC `canViewWarehouse`                                                                 | `getAllWarehousesFilters` |
| POST   | `/`                 | RBAC `canCreateWarehouse` → `validateSchema(warehouseCreateSchema)`                     | `createWarehouse`         |
| PATCH  | `/:id`              | RBAC `canEditWarehouse` → `validatePathParam` → `validateSchema(warehouseUpdateSchema)` | `patchWarehouseById`      |
| DELETE | `/:id`              | RBAC `canDeleteWarehouse` → `validatePathParam`                                         | `deleteWarehouseById`     |

### Controller (controller.ts)

- `getAllWarehouses(req.safeQuery)` → `200 { dataList, total }`; **solo pasa `{ name, status }`** al service (omite `page`/`limit`).
- `getAllWarehousesFilters()` → `200` lista completa.
- `createWarehouse(req.body)` → `201 { message: 'Warehouse created successfully' }`.
- `patchWarehouseById(req.params.id, req.body)` → `200 { message: ... }`.
- `deleteWarehouseById(req.params.id)` → `200 { message: ... }`.

### Service (service.ts)

- `getAllWarehouses({ name, status, limit, page })`: `getSafePagination` (default 20, cap 100), guard `take > 0`, delega al DAO con `take/skip`.
- `getAllWarehousesFilters()`: delega.
- `createWarehouse(data)`: añade `createdOn = new Date()`; `name` cast a string; DAO create.
- `patchWarehouseById(id, data)`: añade `updatedOn = new Date()`; DAO patch.
- `deleteWarehouseById(id)`: DAO delete.

### DAO (dao.ts)

- `getAllWarehouses(name, status, take, skip)`: `prisma.warehouse.findMany` con filtros `name contains mode insensitive` y `status equals`; `orderBy name asc`; `take/skip`; `count` separado con mismo `where`.
- `getAllWarehousesFilters`: `warehouse.findMany()`.
- `createWarehouse`: `warehouse.create({ data })`.
- `deleteWarehouse`: `warehouse.delete({ where })`.
- `patchWarehouseById`: `warehouse.update({ where: { id }, data })`.

### Tipos (types.ts)

`WarehouseRecord`, `WarehousesQuery`, `WarehousesPage`, `WarehouseCreateData`, `WarehousePatchData`, `WarehouseInput`.

### Validación Joi (schemas/warehouse.joi.ts)

```ts
warehouseFiltersSchema: name (≤50 allow ''), status (ACTIVE|INACTIVE|MAINTENANCE allow ''),
                        limit (1..100), page (1..1000)
warehouseCreateSchema:  name (≤50 req), description (≤120 allow ''), address (≤120 allow ''),
                        status (enum req)
warehouseUpdateSchema:  name/description/address (min1 opt), status (enum opt)
```

---

## 8. Building Blocks — Client

### RTK Query (api/warehouseAPI.js)

Tag `Warehouse`. Endpoints: `getAllWarehouses` (`GET /warehouse` params), `getAllWarehousesFilters` (`GET /warehouse/warehouseFilters`), `createWarehouse` (`POST /warehouse`), `updateWarehouseById` (`PATCH /warehouse/:id`), `deleteWarehouseById` (`DELETE /warehouse/:id`). Base `axiosPrivateBaseQuery`.

### Páginas y componentes

- **pages/Warehouse.jsx**: listado paginado, filtros, diálogo de alta/edición.
- **WarehouseDatatable.jsx**: tabla de almacenes.
- **WarehouseDialog.jsx**: formulario con `name`, `description`, `address`, `status`.
- **WarehouseFiltersForm.jsx**: filtros `name` y `status` (catálogo `dataStatus`).

### Utils

- `schema.js`: `WarehouseSchema` Zod (`name` requerido, `status` string requerido, `.passthrough()`).
- `enums.js`: `dataStatus` = `ACTIVE`, `INACTIVE`, `MAINTENANCE`.

---

## 9. Modelo de Datos

### `warehouse` (schema.prisma:459-470)

| Columna       | Tipo            | Constraints / default |
| ------------- | --------------- | --------------------- |
| `id`          | Int             | PK autoincrement      |
| `name`        | String          | VarChar(50) NOT NULL  |
| `description` | String?         | VarChar(120)          |
| `address`     | String?         | VarChar(120)          |
| `status`      | warehouseStatus | default `ACTIVE`      |
| `createdOn`   | DateTime        | Timestamp(3)          |
| `updatedOn`   | DateTime?       | Timestamp(3)          |

Sin `createdBy`/`updatedBy`, sin unicidad de `name`, sin soft-delete.

### `enum warehouseStatus` (schema.prisma:471-475)

`ACTIVE`, `INACTIVE`, `MAINTENANCE`.

### Relaciones

`warehouse` 1:N `stock` (`stockWarehouse`) y 1:N `inventoryMovement` (`inventoryMovementWarehouse`). Al borrar un almacén con stock/movimientos, Prisma falla por FK (`P2003`/RESTRICT según migración).

---

## 10. Contratos de API

Base `/api/v1` · Auth Bearer · CSRF en mutaciones.

### `GET /warehouse`

Query (whitelist): `name?` (≤50), `status?` (enum o `''`), `limit?` 1..100, `page?` 1..1000.
`200` → `{ dataList: [warehouse], total }`. **Nota:** `page`/`limit` se validan pero el controller no los pasa al service (H-2).

### `GET /warehouse/warehouseFilters`

`200` → `[warehouse]` (lista completa).

### `POST /warehouse`

Body `{ name, description?, address?, status }`. `201` → `{ message: 'Warehouse created successfully' }` · `400` · `401` · `403`.

### `PATCH /warehouse/:id`

Path numérico. Body parcial. `200` → `{ message: ... }` · `400` · `401` · `403` · `404`/`204`.

### `DELETE /warehouse/:id`

`200` → `{ message: 'Warehouse deleted successfully' }` · `401` · `403` · `404` · error de FK si tiene stock/movimientos.

---

## 11. Validación

### Joi (Server) — `schemas/warehouse.joi.ts`

Como en §7; `allowUnknown:false` estricto.

### Zod (Client) — `utils/schema.js`

`WarehouseSchema`: `name` string min1, `status` string min1, `.passthrough()`. No valida longitudes máximas de servidor ni `description`/`address`.

**Mismatch conocido:** el cliente trata `status` como string libre; el enum está en `enums.js`. El controller server ignora paginación (H-2).

---

## 12. Seguridad

**Limpio (verificado):**

- Auth: `router.use(verifyToken)`.
- Authz: RBAC `canViewWarehouse`/`canCreateWarehouse`/`canEditWarehouse`/`canDeleteWarehouse`; ADMIN bypass; fail-closed.
- Sin SQL crudo (Prisma `findMany`/`create`/`update`/`delete`).
- Path param validado (`validatePathParam`).
- Joi whitelist estricta.

**Hallazgos:**

- **[LOW] A01** — `deleteWarehouse` físico sin auditoría; puede fallar con P2003 no mapeado a mensaje claro.
- **[LOW] A03** — `warehouse.status` sin constraint de unicidad/uso; no valida que no se borre un almacén `ACTIVE` con stock.
- **[MEDIUM] A04** — rate limiter general no registrado.
- **[LOW] A01** — bypass admin en `verifyRole.ts` por `isAdmin`/`roleId===1`/`jwtId===1`.

---

## 13. Bugs y Deuda Técnica (estado real)

### CRITICAL

Ninguno identificado.

### HIGH

**H-1 — Borrado físico de almacén con dependencias sin manejo** `[correctness]`
`deleteWarehouse` ejecuta `prisma.warehouse.delete`; si existe `stock` o `inventoryMovement` asociado, Prisma lanza error de FK (no mapeado en service). Fix: comprobar dependencias o mapear `P2003` a `409` con mensaje claro; considerar soft-delete/inactivación.

### MEDIUM

- **M-1** `[correctness]` — El controller `getAllWarehouses` pasa solo `{ name, status }` al service; `page`/`limit` validados por Joi se descartan → la paginación del cliente nunca cambia de página (siempre página 1, límite 20). Fix: pasar `req.safeQuery` completo.
- **M-2** `[correctness]` — `POST`/`PATCH` devuelven solo `{ message }`, no el registro creado/actualizado; el cliente debe refetch completo.
- **M-3** `[domain:audit]` — Sin `createdBy`/`updatedBy` en el modelo: no se registra quién crea o modifica un almacén.
- **M-4** `[correctness]` — `name` sin unicidad: se pueden crear almacenes duplicados; el listado ordena por `name` pero no hay índice explícito.
- **M-5** `[correctness]` — `getAllWarehousesFilters` devuelve todos los campos (incluido `description`/`address`) sin proyección; uso pensado para selects.

### LOW / NIT

- **LOW** — `WarehouseSchema` cliente no limita longitudes (50/120) del server.
- **LOW** — `service.ts`: guard `take <= 0` inalcanzable.
- **NIT** — `dao.ts`: JSDoc histórico menciona `status: boolean` y `user` fields que no existen.
- **NIT** — `dao.ts`: `getAllWarehouses` duplica el `where` en `findMany` y `count` (riesgo de drift).
- **NIT** — `routes.ts`: JSDoc/OpenAPI con ejemplos genéricos.

### Reglas de negocio (invariantes)

| #   | Regla                                              | Cumple?                                       |
| --- | -------------------------------------------------- | --------------------------------------------- |
| R1  | `name` ≤50 obligatorio                             | ✅ Joi create; ⚠️ patch exige min1            |
| R2  | `status` ∈ {ACTIVE, INACTIVE, MAINTENANCE}         | ✅ Joi + enum Prisma                          |
| R3  | `createdOn` al crear, `updatedOn` al editar        | ✅ service                                    |
| R4  | Listado filtrado por nombre (insensitive) y estado | ✅ DAO                                        |
| R5  | Paginación respetada                               | ❌ controller omite page/limit (M-1)          |
| R6  | No se borra almacén con stock/movimientos          | ⚠️ depende de FK; error no mapeado (H-1)      |
| R7  | Auditoría de autoría                               | ❌ sin columnas `createdBy`/`updatedBy` (M-3) |

---

## 14. Cobertura y Tests

- **Server**: `apps/server/src/modules/warehouse/__tests__/warehouse-dao.narrow.integration.test.ts`.
- **Client**: `WarehouseDatatable.ui.test.jsx` (+ snapshot). Sin tests de `WarehouseDialog`, `WarehouseFiltersForm`, `schema`.
- **E2E**: sin spec propia.

---

## 15. Seguridad y Permisos (detalle)

Permisos seedeados: `canViewWarehouse`, `canCreateWarehouse`, `canEditWarehouse`, `canDeleteWarehouse`. Roles admitidos: `ADMIN`, `MANAGER`, `USER`. `verifyRole`: ADMIN bypass; no-admin requiere rol + permiso (fail-closed). Sin gating de permisos en frontend.

---

## 16. Glosario

| Término              | Definición                                             |
| -------------------- | ------------------------------------------------------ |
| **Almacén**          | Ubicación física de stock (`warehouse`)                |
| **warehouseStatus**  | ACTIVE / INACTIVE / MAINTENANCE                        |
| **warehouseFilters** | Endpoint de catálogo completo para selects del cliente |
| **INACTIVE**         | Almacén fuera de operación                             |
| **MAINTENANCE**      | Almacén en mantenimiento                               |

---

## 17. Apéndices

### Archivos (LOC)

```
SERVER: types.ts, dao.ts, service.ts, controller.ts, routes.ts,
        schemas/warehouse.joi.ts, __tests__/warehouse-dao.narrow.integration.test.ts
CLIENT: api/warehouseAPI.js, pages/Warehouse.jsx,
        WarehouseDatatable.jsx, WarehouseDialog.jsx, WarehouseFiltersForm.jsx,
        utils/schema.js, utils/enums.js
```

### Middleware Stack (global, app.ts)

`helmet` → `permissions-policy` → `express.urlencoded` → `express.json` → `cookieParser` → `cors` → `telemetry` → `csrfConditional` en `/api/v1` → rutas → 404 → `sentry` → `errorHandler`. Router de warehouse: `verifyToken` global + RBAC/Joi por ruta.

### Referencias

- `docs/application-context.md` §4, §8
- `apps/server/prisma/schema.prisma:459-478`
- `apps/server/src/modules/stock/`, `apps/server/src/modules/inventoryMovement/`
- `openspec/changes/adjust-global-rate-limit/`
