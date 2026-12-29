# Módulo: Stock — Server + Client

> Documentación técnica **actualizada** del módulo **Stock**.
> arc42 / C4 / IEEE 1016 · End-to-end (frontend → backend).
> Backend: `apps/server/src/modules/stock/` (TypeScript). Client: `apps/client/src/modules/stock/`.
> **Estado real**: listado/alerts/CRUD operativos; ruta por producto inalcanzable y sin total en listado (ver §13). Última revisión: 2026-12-28.

---

## 1. Metadatos

| Campo            | Valor                                                                   |
| ---------------- | ----------------------------------------------------------------------- |
| **Módulo**       | `stock`                                                                 |
| **Estado real**  | Operativo con hallazgos de enrutado y semántica de alertas              |
| **Path Server**  | `apps/server/src/modules/stock/` (`.ts`)                                |
| **Path Client**  | `apps/client/src/modules/stock/` (`.jsx`, `.js`)                        |
| **Base URL API** | `/api/v1/stock`                                                         |
| **Mounted at**   | `apps/server/src/routes/v1/index.ts:41` → `router.use('/stock', stock)` |

---

## 2. Introducción y Objetivos

Control de **inventario por producto/almacén/lote**: cantidad, mínimo/máximo, coste unitario, unidad de medida (`PIECES`, `KILOGRAMS`, `LITERS`, `METERS`), caducidad y alertas de **stock bajo** (`quantity < minimum`) y **caducado** (`expirationDate < CURRENT_DATE`).

**Funcionalidades previstas:**

- Listado paginado con filtros (`productId`, `warehouseId`, `lot`, `unitMeasure`, `stocksExpirated`, `stocksLow`).
- Consulta de stock por `productId`.
- Alertas agregadas (`expired`, `lowStock`).
- CRUD de registros de stock individuales.
- Cálculo `totalCost = quantity × COALESCE(unitCost, product.cost)`.

**Funcionalidades operativas hoy:** listado, alertas y CRUD. La ruta `GET /stock` con `/:id` de producto no existe: el segundo handler `getStockByProductId` quedó registrado en `GET /` y es inalcanzable. La valoración FIFO/LIFO/promedio del README **no existe en código** (solo `quantity × coste`).

---

## 3. Contexto y Alcance

```
[Admin/Manager/User] ──JWT+CSRF──▶ stock ──▶ /api/v1/stock
                                      ├── N:1 ──▶ products (productId)
                                      ├── N:1 ──▶ warehouse (warehouseId)
                                      ├── N:1 ──▶ users (createdBy/updatedBy)
                                      └── movimientos: inventoryMovement (módulo aparte)
```

**In-Scope**: CRUD de entradas de stock, filtros, alertas, coste total calculado, RBAC.
**Out-of-Scope**: movimientos de inventario (módulo `inventoryMovement`), actualización automática de stock en ventas/compras, valoración FIFO/LIFO, reservas.

---

## 4. Restricciones

| ID   | Restricción                                                                      |
| ---- | -------------------------------------------------------------------------------- |
| C-01 | PostgreSQL + Prisma ORM (listado y alertas con `$queryRaw`)                      |
| C-02 | Express + React + RTK Query                                                      |
| C-03 | `verifyToken` en todo el router                                                  |
| C-04 | Roles permitidos: ADMIN, MANAGER, USER + permisos `can*Stock`                    |
| C-05 | `quantity`, `minimum`, `maximum` enteros ≥ 0; `unitMeasure` enum cerrado         |
| C-06 | `@@unique([productId, warehouseId, lot, expirationDate])` (`unique_stock_entry`) |
| C-07 | `unitCost` Decimal(10,2) ≥ 0 opcional                                            |
| C-08 | Paginación con `getSafePagination` (cap 100)                                     |

---

## 5. Stack Tecnológico

Express, Prisma (`$queryRaw`, `create`, `update`, `delete`), PostgreSQL, Joi, React, RTK Query, React Hook Form + Zod, date-fns, react-i18next, shadcn/ui.

---

## 6. Arquitectura del Módulo

```
apps/server/src/modules/stock/
├── types.ts                   # StockRecord, StockListFilters, StockCreateData/UpdateData, StockAlerts
├── dao.ts                     # getAllStock ($queryRaw), getStockByProductId, getStockAlerts, create/update/delete
├── service.ts                 # paginación, normalización, timestamps/usuarios
├── controller.ts              # 6 handlers
├── routes.ts                  # 6 rutas (GET '/' duplicado) + RBAC + Joi
└── schemas/stock.joi.ts       # stockFiltersSchema, stockCreateSchema, stockUpdateSchema

apps/client/src/modules/stock/
├── api/stockAPI.js            # 6 endpoints RTK Query (tag 'Stock')
├── pages/Stock.jsx            # estado, alertas, filtros, diálogo
├── components/StockDatatable.jsx, StockDialog.jsx (700 LOC), StockFiltersForm.jsx
└── utils/schema.js, utils/enums.js
```

---

## 7. Building Blocks — Server

### Router (routes.ts)

Middleware global: `router.use(verifyToken)`. Todos los endpoints exigen roles `ADMIN`/`MANAGER`/`USER` + permiso correspondiente.

| Método | Ruta      | Middlewares                                                                     | Handler                              |
| ------ | --------- | ------------------------------------------------------------------------------- | ------------------------------------ |
| GET    | `/`       | RBAC `canViewStock` → `validateQueryParams(stockFiltersSchema)`                 | `getAllStock`                        |
| GET    | `/` (dup) | RBAC `canViewStock`                                                             | `getStockByProductId` (inalcanzable) |
| GET    | `/alerts` | RBAC `canViewStock`                                                             | `getStockAlerts`                     |
| POST   | `/`       | RBAC `canCreateStock` → `validateSchema(stockCreateSchema)`                     | `createStock`                        |
| PATCH  | `/:id`    | RBAC `canEditStock` → `validatePathParam` → `validateSchema(stockUpdateSchema)` | `patchStockById`                     |
| DELETE | `/:id`    | RBAC `canDeleteStock` → `validatePathParam`                                     | `deleteStockById`                    |

### Controller (controller.ts)

- `getAllStock(req.safeQuery)` → `200` (array de filas enriquecidas; el DAO no calcula `total`).
- `getStockByProductId(req.params.id)` → `200` (productId, no id de stock).
- `getStockAlerts()` → `200 { expired, lowStock }`.
- `createStock(req.userId, req.body)` → `201` (registro creado; el controller envuelve/retorna).
- `patchStockById(req.params.id, req.body, req.userId)` → `200`.
- `deleteStockById(req.params.id)` → `200`.

### Service (service.ts)

- `getAllStock(filters)`: `getSafePagination`, guard `take > 0`, normaliza ids/filtros, DAO.
- `getStockByProductId(id)`: delega.
- `getStockAlerts()`: delega.
- `createStock(userId, data)`: `StockCreateData` con `quantity/minimum` numéricos, `maximum`/`unitCost`/`lot` nullables, `expirationDate` Date o null, `createdOn = new Date()`, `createdBy = Number(userId)`, `warehouseId/productId` numéricos.
- `updateStockById(stockId, data, userId)`: spread parcial + `expirationDate` Date, `updatedBy`, `updatedOn`; DAO update.
- `deleteStockById(stockId)`: borrado físico.

### DAO (dao.ts)

- `getAllStock`: `$queryRaw` con joins a `users` (2 alias), `products`, `warehouse`; columnas calculadas `expirationStatus` (`EXPIRED`/`NOT EXPIRED`/null) y `totalCost` (`quantity * COALESCE(unitCost, p.cost)`); filtros parametrizados (`productId`, `warehouseId`, `lot ILIKE`, `unitMeasure`, `stocksExpirated`, `stocksLow`); `ORDER BY createdOn DESC`; `LIMIT/OFFSET`. **Sin `total` ni count**.
- `getStockByProductId`: `stock.findFirst({ where: { productId } })` (devuelve solo el primer registro).
- `getStockAlerts`: `$queryRaw` con `COUNT` de expirados (`expirationDate < CURRENT_DATE`, ignora null) y `lowStock` (`quantity < minimum`).
- `createStock`: `prisma.stock.create` con `connect` a warehouse/product/user (`userStockCreated`).
- `updateStock`: update parcial con `connect` condicional; `userStockUpdated.connect(id: data.updatedBy)` siempre.
- `deleteStock`: `prisma.stock.delete`.

### Tipos (types.ts)

`StockRecord`, `StockQuery`/`StockListFilters`, `StockInput`, `StockCreateData`, `StockUpdateData`, `StockAlerts`.

### Validación Joi (schemas/stock.joi.ts)

```ts
stockFiltersSchema: productId? (string allow ''), warehouseId? (string allow ''),
                    lot? (≤50 allow ''), unitMeasure? (PIECES|KILOGRAMS|LITERS|METERS allow ''),
                    stocksExpirated? (bool allow ''), stocksLow? (bool allow '')
stockCreateSchema:  quantity (int ≥0 req), minimum (int ≥0 req), maximum (int ≥0/null opt),
                    lot (≤50 allow ''), unitMeasure req, expirationDate (date/null),
                    productId req, warehouseId req, unitCost (2 dec ≥0/null opt)
stockUpdateSchema:  parcial + .min(1)
```

---

## 8. Building Blocks — Client

### RTK Query (api/stockAPI.js)

Tag `Stock`. Endpoints: `getAllStock` (`GET /stock`), `getStockByProductId` (`GET /stock/:id` **inexistente en server**), `getStockAlerts` (`GET /stock/alerts`), `createStock` (`POST /stock/`), `updateStockById` (`PATCH /stock/:id`), `deleteStockById` (`DELETE /stock/:id`).

### Página (pages/Stock.jsx, 362 LOC)

Estado de listado, filtros y paginación; consume `useGetStockAlertsQuery` para badges; abre `StockDialog` para alta/edición y maneja alertas de éxito/error.

### Componentes

- **StockDatatable.jsx**: columnas de stock (producto, almacén, lote, cantidad, mínimo/máximo, unidad, caducidad, coste total, estado).
- **StockDialog.jsx** (700 LOC): formulario de alta/edición con producto, almacén, cantidades, lote, unidad, caducidad, `unitCost`; lógica de filtros de producto/almacén.
- **StockFiltersForm.jsx** (252 LOC): filtros por producto, almacén, lote, unidad, `stocksExpirated`, `stocksLow`.

### Utils

- `schema.js` (76 LOC): `StockSchema` Zod (strings de formulario transformados a números, validaciones de cantidad/mínimos).
- `enums.js` (6 LOC): unidades (`PIECES`, `KILOGRAMS`, `LITERS`, `METERS`).

---

## 9. Modelo de Datos

### `stock` (schema.prisma:479-508)

| Columna          | Tipo             | Constraints / default |
| ---------------- | ---------------- | --------------------- |
| `id`             | Int              | PK autoincrement      |
| `quantity`       | Int              | default 0             |
| `minimum`        | Int              | default 0             |
| `maximum`        | Int?             |                       |
| `unitCost`       | Decimal?         | Decimal(10,2)         |
| `lot`            | String?          | VarChar(50)           |
| `unitMeasure`    | unitMeasureStock | default `PIECES`      |
| `expirationDate` | DateTime?        | Timestamp(3)          |
| `productId`      | Int              | FK → products.id      |
| `warehouseId`    | Int              | FK → warehouse.id     |
| `createdBy`      | Int              | FK → users.id         |
| `createdOn`      | DateTime         | Timestamp(3)          |
| `updatedBy`      | Int?             | FK → users.id         |
| `updatedOn`      | DateTime?        | Timestamp(3)          |

Constraint `@@unique([productId, warehouseId, lot, expirationDate], name: "unique_stock_entry")` (permite varios registros si difieren lote/caducidad).

### `enum unitMeasureStock`

`PIECES`, `KILOGRAMS`, `LITERS`, `METERS`.

### Relaciones

`stock` N:1 `products` (`stockProduct`), N:1 `warehouse` (`stockWarehouse`), N:1 `users` (`userStockCreated`/`userStockUpdated`). `products` y `warehouse` tienen inversas 1:N. Sin soft-delete ni índices propios aparte del unique.

---

## 10. Contratos de API

Base `/api/v1` · Auth Bearer · CSRF en mutaciones.

### `GET /stock`

Query (whitelist): `productId?`, `warehouseId?`, `lot?`, `unitMeasure?`, `stocksExpirated?`, `stocksLow?`, `limit?` 1..100, `page?` 1..1000 (Joi no valida limit/page en el schema de filtros; `getSafePagination` aplica defaults/cap).
`200` → array de filas `stock + userStockCreatedName + userStockUpdatedName + productName + productPrice + productCost + warehouseName + expirationStatus + totalCost`. (No devuelve `total`.)

### `GET /stock/alerts`

`200` → `{ expired: number, lowStock: number }`.

### `GET /stock/:id` (cliente) — **No implementado en server**

El server solo tiene `GET /` duplicado; una petición `GET /stock/5` cae en 404 (no hay ruta `/:id` para GET).

### `POST /stock`

Body `stockCreateSchema` (ver §7). `201` → registro creado · `400` · `401` · `403` · `409` si viola `unique_stock_entry`.

### `PATCH /stock/:id`

Path numérico. Body parcial (`stockUpdateSchema`, `.min(1)`). `200` → actualizado · `400` · `401` · `403` · `404`/`204`.

### `DELETE /stock/:id`

`200` → eliminado · `401` · `403` · `404`.

---

## 11. Validación

### Joi (Server) — `schemas/stock.joi.ts`

Como en §7. `stockFiltersSchema` **no declara `limit`/`page`** (validación con `allowUnknown:false` los rechaza si se envían? Verificar: `validateQueryParams` aplica whitelist estricta → paginación desde cliente puede fallar con 400; gap). `unitMeasure` y números validados.

### Zod (Client) — `utils/schema.js`

`StockSchema`: cantidades desde inputs string; transformaciones a número; valida positivos y mínimos; `unitMeasure` y `expirationDate` del formulario.

**Mismatch conocido:** el cliente llama `GET /stock/:id` para stock por producto; el server no tiene esa ruta (H-1).

---

## 12. Seguridad

**Limpio (verificado):**

- Auth: `router.use(verifyToken)`.
- Authz: RBAC `canViewStock`/`canCreateStock`/`canEditStock`/`canDeleteStock`; ADMIN bypass; fail-closed.
- SQL: `$queryRaw` con `Prisma.sql` y bindings parametrizados (filtros booleanos/números/strings sin interpolación directa).
- Path param validado (`validatePathParam`).
- Escritura: `createdBy`/`updatedBy` desde JWT.
- Paginación acotada en el service (`getSafePagination`).

**Hallazgos:**

- **[LOW] A03** — `getStockAlerts` usa `$queryRaw` sin `Prisma.sql`/tag tipado (template directo, sin parámetros de usuario; riesgo bajo).
- **[LOW] A01** — `getStockByProductId` devuelve `findFirst` sin orden: si un producto tiene stock en varios almacenes, el resultado es indeterminado.
- **[MEDIUM] A04** — rate limiter general no registrado.
- **[LOW] A01** — bypass admin en `verifyRole.ts` por `isAdmin`/`roleId===1`/`jwtId===1`.

---

## 13. Bugs y Deuda Técnica (estado real)

### CRITICAL

Ninguno identificado.

### HIGH

**H-1 — Ruta `GET /stock/:id` (stock por producto) no existe; handler duplicado en `GET /`** `[correctness]`
`routes.ts:137-142` registra `getStockByProductId` en `GET /` (segunda vez), por lo que nunca se ejecuta; `stockAPI.js:56` llama `GET /stock/${id}` → 404. Además el handler espera `req.params.id` (que no existe en `GET /`).
**Fix:** registrar `router.get('/:id', ..., validatePathParam, getStockByProductId)` y eliminar el duplicado `GET /`.

**H-2 — Filtros de paginación rechazados por Joi** `[correctness]`
`stockFiltersSchema` no incluye `limit`/`page`, pero el cliente envía paginación y `validateQueryParams` es whitelist estricta → 400. Verificar el middleware; si es estricto, añadir `limit` (1..100) y `page` (1..1000).
**Fix:** agregar `limit`/`page` al schema de filtros.

### MEDIUM

- **M-1** `[correctness]` — `getAllStock` no devuelve `total` (el cliente pagina solo con el array); falta `count` con los mismos filtros.
- **M-2** `[domain:invariant]` — `stocksExpirated` en el `WHERE`: cuando es `TRUE`, la condición incluye `expirationDate IS NULL` (devuelve también los sin caducidad como "expirados"). Fix: excluir null (`IS NOT NULL AND < CURRENT_DATE`).
- **M-3** `[domain:invariant]` — `createStock`/`updateStock` no registran `inventoryMovement` ni validan stock negativo en movimientos; no hay sincronización automática con ventas/compras en este módulo (se hace en otros services; verificar consistencia).
- **M-4** `[correctness]` — `updateStock` conecta `userStockUpdated` con `data.updatedBy` siempre; si el caller no envía `updatedBy` (service sí) Prisma falla; tipar como obligatorio.
- **M-5** `[domain:audit]` — delete físico de stock sin log ni movimiento de ajuste.
- **M-6** `[perf]` — `$queryRaw` de listado sin count ni transacción; `ORDER BY createdOn DESC` sin índice explícito.

### LOW / NIT

- **LOW** — `getStockAlerts` cuenta expirados y lowStock por separado (mismo registro puede contar en ambos, correcto) pero no filtra por almacén/producto.
- **LOW** — `dao.ts`: `...(data.maximum !== undefined && { maximum: data.maximum })` duplicado en `createStock` (líneas consecutivas).
- **LOW** — `service.ts`: guard `take <= 0` inalcanzable.
- **NIT** — `types.ts`: docs mencionan `statusCode`/`StockAlerts` sin detalle.
- **NIT** — `enums.js` del cliente replica el enum Prisma; riesgo de drift.

### Reglas de negocio (invariantes)

| #   | Regla                                                     | Cumple?                                      |
| --- | --------------------------------------------------------- | -------------------------------------------- |
| R1  | Entrada única por producto+almacén+lote+caducidad         | ✅ `unique_stock_entry`                      |
| R2  | `quantity`/`minimum`/`maximum` ≥ 0                        | ✅ Joi + Zod                                 |
| R3  | Alerta de stock bajo = `quantity < minimum`               | ✅ SQL de alerts/filtro                      |
| R4  | Alerta de caducado = `expirationDate < CURRENT_DATE`      | ⚠️ filtro incluye null (M-2)                 |
| R5  | `totalCost = quantity × COALESCE(unitCost, product.cost)` | ✅ SQL listado                               |
| R6  | `createdBy`/`updatedBy` del token                         | ✅ service                                   |
| R7  | Paginación acotada                                        | ✅ service; ❌ filtros Joi (H-2)             |
| R8  | Stock por producto accesible                              | ❌ ruta rota (H-1)                           |
| R9  | Movimientos de stock auditables                           | ❌ fuera de este módulo; delete físico (M-5) |

---

## 14. Cobertura y Tests

- **Server**: sin tests unitarios/integración propios de `stock`; cobertura indirecta con `tests/integration/authorization/permission-guard-inventory.integration.test.ts` (guardas de permisos de inventario).
- **Client**: `StockDatatable.ui.test.jsx` (+ snapshot). Sin tests de `StockDialog`, `StockFiltersForm`, `Stock.jsx`, `schema`.
- **E2E**: sin spec propia.

---

## 15. Seguridad y Permisos (detalle)

Permisos seedeados: `canViewStock`, `canCreateStock`, `canEditStock`, `canDeleteStock`. Roles: `ADMIN`, `MANAGER`, `USER`. `verifyRole`: ADMIN bypass; no-admin requiere rol permitido + permiso (fail-closed). Sin gating de permisos en frontend.

---

## 16. Glosario

| Término         | Definición                                                        |
| --------------- | ----------------------------------------------------------------- |
| **Stock entry** | Registro de cantidad de un producto en almacén/lote/caducidad     |
| **Stock bajo**  | `quantity < minimum`                                              |
| **Caducado**    | `expirationDate < CURRENT_DATE`                                   |
| **unitMeasure** | Unidad: PIECES/KILOGRAMS/LITERS/METERS                            |
| **totalCost**   | `quantity × COALESCE(unitCost, product.cost)` (valoración simple) |
| **FIFO/LIFO**   | No implementado (claim README sin evidencia)                      |

---

## 17. Apéndices

### Archivos (LOC)

```
SERVER: types.ts, dao.ts, service.ts, controller.ts, routes.ts (375),
        schemas/stock.joi.ts
CLIENT: api/stockAPI.js (74), pages/Stock.jsx (362), StockDatatable.jsx (120),
        StockDialog.jsx (700), StockFiltersForm.jsx (252),
        utils/schema.js (76), utils/enums.js (6)
```

### Middleware Stack (global, app.ts)

`helmet` → `permissions-policy` → `express.urlencoded` → `express.json` → `cookieParser` → `cors` → `telemetry` → `csrfConditional` en `/api/v1` → rutas → 404 → `sentry` → `errorHandler`. Router de stock: `verifyToken` global + RBAC/Joi por ruta.

### Referencias

- `docs/application-context.md` §8, §12
- `apps/server/prisma/schema.prisma:459-540`
- `openspec/changes/adjust-global-rate-limit/`
