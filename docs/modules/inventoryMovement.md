# Módulo: InventoryMovement (Movimientos de inventario) — Server + Client

> Documentación técnica **actualizada** del módulo **InventoryMovement**.
> arc42 / C4 / IEEE 1016 · End-to-end (frontend → backend).
> Backend: `apps/server/src/modules/inventoryMovement/` (TypeScript). Client: `apps/client/src/modules/inventoryMovement/`.
> **Estado real**: listado/CRUD básico; cliente apunta a URL inexistente y create no completa autoría (ver §13). Última revisión: 2026-12-28.

---

## 1. Metadatos

| Campo            | Valor                                                                                            |
| ---------------- | ------------------------------------------------------------------------------------------------ |
| **Módulo**       | `inventoryMovement`                                                                              |
| **Estado real**  | Listado operativo · Create bloqueado en persistencia · Cliente con URL rota (C-1, H-1)           |
| **Path Server**  | `apps/server/src/modules/inventoryMovement/` (`.ts`)                                             |
| **Path Client**  | `apps/client/src/modules/inventoryMovement/` (`.jsx`, `.js`)                                     |
| **Base URL API** | `/api/v1/inventory-movement` (server) · cliente llama `/inventory-movements`                     |
| **Mounted at**   | `apps/server/src/routes/v1/index.ts:42` → `router.use('/inventory-movement', inventoryMovement)` |

---

## 2. Introducción y Objetivos

Registro de **movimientos de inventario** por producto/almacén con tipo (`ENTRY`, `EXIT`, `TRANSFERENCE`, `ADJUSTMENT`), cantidad, motivo y opcionales `purchaseId`/`saleId`.

**Funcionalidades previstas:**

- Listado paginado con filtros por producto, almacén, tipo y rango de fechas.
- Alta, edición parcial y borrado de movimientos.
- Vínculo opcional a compra/venta que originó el movimiento.

**Funcionalidades operativas hoy:** listado paginado con filtros `productId`, `warehouseId`, `type`. El alta falla al persistir porque `createInventoryMovement` no completa `createdBy`/`createdOn` (obligatorios en BD) y el cliente usa una ruta que no existe. Los filtros `startDate`/`endDate` se aceptan en Joi pero el service no los usa.

---

## 3. Contexto y Alcance

```
[Admin/Manager] ──JWT+CSRF──▶ inventoryMovement ──▶ /api/v1/inventory-movement
                                         ├── N:1 ──▶ products (productId)
                                         ├── N:1 ──▶ warehouse (warehouseId)
                                         ├── N:1? ─▶ purchase (purchaseId)
                                         ├── N:1? ─▶ sale (saleId)
                                         └── N:1 ──▶ users (createdBy/updatedBy)
```

**In-Scope**: CRUD de movimientos, filtros y paginación.
**Out-of-Scope**: recálculo de stock (módulo `stock`; aquí no se actualiza `stock.quantity` al crear/editar/borrar), transferencias multi-almacén reales, validación de stock disponible.

---

## 4. Restricciones

| ID   | Restricción                                                                                 |
| ---- | ------------------------------------------------------------------------------------------- |
| C-01 | PostgreSQL + Prisma ORM                                                                     |
| C-02 | Express + React + RTK Query                                                                 |
| C-03 | `verifyToken` en todo el router                                                             |
| C-04 | Roles: ADMIN, MANAGER, USER en GET; **ADMIN/MANAGER** en POST/PATCH/DELETE                  |
| C-05 | Permisos `canViewInventory`, `canCreateInventory`, `canEditInventory`, `canDeleteInventory` |
| C-06 | `type` enum `movementType` (ENTRY/EXIT/TRANSFERENCE/ADJUSTMENT)                             |
| C-07 | `quantity` entero positivo                                                                  |
| C-08 | Paginación con `getSafePagination` (cap 100)                                                |

---

## 5. Stack Tecnológico

Express, Prisma, PostgreSQL, Joi, React, RTK Query, React Hook Form + Zod, react-i18next, shadcn/ui.

---

## 6. Arquitectura del Módulo

```
apps/server/src/modules/inventoryMovement/
├── types.ts                              # InventoryMovement, inputs, filtros
├── dao.ts                                # getAllInventoryMovements + count, create/update/delete
├── service.ts                            # paginación, delegación
├── controller.ts                         # 4 handlers
├── routes.ts                             # 4 rutas + RBAC + Joi
└── schemas/inventoryMovement.joi.ts      # filters, create, update

apps/client/src/modules/inventoryMovement/
├── api/inventoryMovementAPI.js           # 4 endpoints RTK Query (tag 'InventoryMovement')
├── pages/InventoryMovement.jsx           # 349 LOC
├── components/InventoryMovementDatatable.jsx, InventoryMovementDialog.jsx, InventoryMovementFiltersForm.jsx
└── utils/schema.js, utils/enums.js
```

---

## 7. Building Blocks — Server

### Router (routes.ts)

Middleware global: `router.use(verifyToken)`.

| Método | Ruta   | Middlewares                                                                                | Handler                       |
| ------ | ------ | ------------------------------------------------------------------------------------------ | ----------------------------- |
| GET    | `/`    | RBAC `{ADMIN,MANAGER,USER + canViewInventory}` → `validateQueryParams(filters)`            | `getAllInventoryMovements`    |
| POST   | `/`    | RBAC `{ADMIN,MANAGER + canCreateInventory}` → `validateSchema(create)`                     | `createInventoryMovement`     |
| PATCH  | `/:id` | RBAC `{ADMIN,MANAGER + canEditInventory}` → `validatePathParam` → `validateSchema(update)` | `updateInventoryMovementById` |
| DELETE | `/:id` | RBAC `{ADMIN,MANAGER + canDeleteInventory}` → `validatePathParam`                          | `deleteInventoryMovementById` |

### Controller (controller.ts)

- `getAllInventoryMovements(req.safeQuery)` → `200 { dataList, total }` (pasa `productId`, `warehouseId`, `type`, `limit`, `page`; **no** `startDate`/`endDate`).
- `createInventoryMovement(req.body)` → `201` registro creado (sin `req.userId`).
- `updateInventoryMovementById(req.params.id, req.body)` → `200` (sin `req.userId`).
- `deleteInventoryMovementById(req.params.id)` → `200`.

### Service (service.ts)

- `getAllInventoryMovements({ productId, warehouseId, type, limit, page })`: `getSafePagination`, guard `take > 0`, DAO con `take/skip`; `startDate`/`endDate` no se propagan.
- `createInventoryMovement(data)`: cast directo a `CreateInventoryMovementData`; **no completa `createdBy`/`createdOn`** (gap reconocido en comentario).
- `updateInventoryMovementById(id, data)`: delegación directa (no setea `updatedBy`/`updatedOn`).
- `deleteInventoryMovementById(id)`: lu00ednea recta al DAO.

### DAO (dao.ts)

- `getAllInventoryMovements`: `prisma.inventoryMovement.findMany` con filtros `productId`, `warehouseId`, `type`, `include` de relaciones (product/warehouse/usuarios/purchase/sale), `ORDER BY` implícito + `take/skip`; `count` separado con mismo `where`.
- `createInventoryMovement`: `prisma.inventoryMovement.create` con `data` (relaciones o FKs según implementación; requiere `createdBy`/`createdOn`).
- `updateInventoryMovementById`: `prisma.inventoryMovement.update({ where: { id }, data })`.
- `deleteInventoryMovementById`: `prisma.inventoryMovement.delete`.

### Tipos (types.ts)

`InventoryMovement`, `MovementType` (enum Prisma), `InventoryMovementWithRelations`, `CreateInventoryMovementInput`, `UpdateInventoryMovementInput`, `InventoryMovementFilters`, `InventoryMovementDaoFilters`, `CreateInventoryMovementData`, `UpdateInventoryMovementData`, `InventoryMovementServiceResult`.

### Validación Joi (schemas/inventoryMovement.joi.ts)

```ts
inventoryMovementFiltersSchema: productId?, warehouseId?, type? (ENTRY|EXIT|TRANSFERENCE|ADJUSTMENT),
                                startDate?/endDate? (iso, endDate >= startDate), limit (1..100), page (1..1000)
inventoryMovementCreateSchema:  productId req, warehouseId req, quantity (int > 0 req), type req,
                                reason (≤200), purchaseId?, saleId?
inventoryMovementUpdateSchema:  todos opcionales (mismos campos)
```

---

## 8. Building Blocks — Client

### RTK Query (api/inventoryMovementAPI.js)

Tag `InventoryMovement`. Endpoints: `getAllInventoryMovements` (`GET /inventory-movements`), `createInventoryMovement` (`POST /inventory-movements`), `updateInventoryMovementById` (`PATCH /inventory-movements/:id`), `deleteInventoryMovementById` (`DELETE /inventory-movements/:id`).

⚠️ El server monta `/api/v1/inventory-movement` (singular) → **todas las llamadas del cliente devuelven 404** (H-1).

### Página (pages/InventoryMovement.jsx, 349 LOC)

Estado de listado, filtros, paginación y diálogo; handlers de guardar/eliminar con alertas; carga catálogos de productos y almacenes para el formulario.

### Componentes

- **InventoryMovementDatatable.jsx** (72 LOC): tabla de movimientos (producto, almacén, tipo, cantidad, motivo, fecha, usuario).
- **InventoryMovementDialog.jsx** (306 LOC): formulario alta/edición (`productId`, `warehouseId`, `quantity`, `type`, `reason`, `purchaseId`, `saleId`).
- **InventoryMovementFiltersForm.jsx** (290 LOC): filtros por producto, almacén, tipo y fechas (`startDate`, `endDate`).

### Utils

- `schema.js` (34 LOC): `InventoryMovementSchema` Zod: `productId`/`warehouseId` string no vacío, `quantity` string→int > 0, `type` enum, `reason?`, `purchaseId?`, `saleId?`, `.passthrough()`.
- `enums.js` (13 LOC): `movementTypes` y `MOVEMENT_TYPES` (`ENTRY`, `EXIT`, `TRANSFERENCE`, `ADJUSTMENT`).

---

## 9. Modelo de Datos

### `inventoryMovement` (schema.prisma:510-530)

| Columna       | Tipo         | Constraints / default    |
| ------------- | ------------ | ------------------------ |
| `id`          | Int          | PK autoincrement         |
| `productId`   | Int          | FK → products.id         |
| `warehouseId` | Int          | FK → warehouse.id        |
| `quantity`    | Int          |                          |
| `type`        | movementType |                          |
| `reason`      | String?      | VarChar(200)             |
| `createdBy`   | Int          | FK → users.id (NOT NULL) |
| `createdOn`   | DateTime     | Timestamp(3) (NOT NULL)  |
| `updatedBy`   | Int?         | FK → users.id            |
| `updatedOn`   | DateTime?    | Timestamp(3)             |
| `purchaseId`  | Int?         | FK → purchase.id         |
| `saleId`      | Int?         | FK → sale.id             |

### `enum movementType` (schema.prisma:531-536)

`ENTRY`, `EXIT`, `TRANSFERENCE`, `ADJUSTMENT`.

### Relaciones

N:1 `products` (`inventoryMovementProduct`), N:1 `warehouse` (`inventoryMovementWarehouse`), N:1 `users` (`inventoryMovementUserCreated`/`UserUpdated`), N:1 opcional `purchase` (`inventoryMovementPurchase`) y `sale` (`inventoryMovementSale`). Sin soft-delete, sin índices propios.

---

## 10. Contratos de API

Base `/api/v1` · Auth Bearer · CSRF en mutaciones.

### `GET /inventory-movement`

Query (whitelist): `productId?`, `warehouseId?`, `type?` (enum), `startDate?`/`endDate?` (ISO, `endDate >= startDate`), `page?` 1..1000, `limit?` 1..100 (default 20).
`200` → `{ dataList: [movement con relaciones], total }` · `400` · `401` · `403`. **Fechas aceptadas pero ignoradas en el filtro (M-1).**

### `POST /inventory-movement`

Body: `{ productId, warehouseId, quantity (>0), type, reason?, purchaseId?, saleId? }`.
`201` → registro creado · `400` · `401` · `403` (solo ADMIN/MANAGER) · `500` (hoy: falta `createdBy`/`createdOn`, C-1).

### `PATCH /inventory-movement/:id`

Path numérico. Body parcial. `200` → actualizado · `400` · `401` · `403` · `404`/`204`.

### `DELETE /inventory-movement/:id`

`200` → eliminado · `401` · `403` · `404`.

---

## 11. Validación

### Joi (Server) — `schemas/inventoryMovement.joi.ts`

Como en §7; `allowUnknown:false` estricto.

### Zod (Client) — `utils/schema.js`

`InventoryMovementSchema`: `productId`/`warehouseId` string; `quantity` string → int > 0; `type` enum; opcionales; `.passthrough()`.

**Mismatch conocido:** el cliente envía `productId`/`warehouseId` como strings (Joi exige números enteros → 400). El formulario debe convertir a número.

---

## 12. Seguridad

**Limpio (verificado):**

- Auth: `router.use(verifyToken)`.
- Authz: RBAC por endpoint; GET permite USER; mutaciones solo ADMIN/MANAGER; fail-closed.
- Sin SQL crudo (Prisma).
- Path param validado (`validatePathParam`).
- Joi whitelist estricta.
- Paginación acotada.

**Hallazgos:**

- **[HIGH] A04** — `createInventoryMovement`: `createdBy` no se toma del JWT (no pasa `req.userId`); el JSDoc de controller no lo contempla. Si llegara desde el body sería spoofeable; actualmente el service no lo rellena (C-1).
- **[LOW] A01** — `verifyRole.ts`: bypass ADMIN por `isAdmin`/`roleId===1`/`jwtId===1`.
- **[MEDIUM] A04** — rate limiter general no registrado.
- **[LOW] A01** — Create/update/delete no auditan quién realiza la operación ni si se ajustó stock.

---

## 13. Bugs y Deuda Técnica (estado real)

### CRITICAL (bloqueantes)

**C-1 — `POST /inventory-movement` no puede persistir** `[correctness]`
El modelo exige `createdBy` (FK users) y `createdOn`; `service.createInventoryMovement` pasa el body sin añadirlos (`data as CreateInventoryMovementData`, comentario "esta ruta todavía no completa") y el controller no pasa `req.userId`. Resultado: Prisma falla en `create` → 500.
**Fix:** controller pasa `req.userId`; service fija `createdBy: Number(userId)`, `createdOn: new Date()`; idem `updatedBy`/`updatedOn` en PATCH.

### HIGH

**H-1 — URLs del cliente no coinciden con el mount del servidor** `[correctness]`
Server: `router.use('/inventory-movement', inventoryMovement)` (`routes/v1/index.ts:42`). Cliente: `inventoryMovementAPI.js` usa `/inventory-movements` (plural) en los 4 endpoints → todas las peticiones del cliente son 404.
**Fix:** alinear el path (cliente a `/inventory-movement` o montar `/inventory-movements` en servidor) y fijar test de contrato.

**H-2 — El create no actualiza `stock`; no valida stock disponible** `[domain:invariant]`
Crear un movimiento `ENTRY`/`EXIT`/`ADJUSTMENT` no modifica `stock.quantity` y no comprueba disponibilidad en `EXIT`/`TRANSFERENCE`. El inventario queda inconsistente con los movimientos. Fix: aplicar el efecto en transacción (`stock` upsert/ajuste) y rechazar EXIT sin stock suficiente.

### MEDIUM

- **M-1** `[correctness]` — Filtros `startDate`/`endDate`: Joi los valida pero el controller/service/DAO no los aplican; el listado ignora el rango.
- **M-2** `[correctness]` — `PATCH` puede cambiar `type`, `quantity`, `productId`/`warehouseId` sin compensar el efecto en stock (si se implementa H-2, recalcular diferencia).
- **M-3** `[domain:audit]` — `DELETE` físico de un movimiento sin log; edición/borrado alteran el historial de inventario.
- **M-4** `[correctness]` — Cliente `schema.js` envía `productId`/`warehouseId` como string a un Joi que espera enteros (si se corrige H-1, aparecerá 400).
- **M-5** `[correctness]` — `inventoryMovementUpdateSchema` no tiene `.min(1)`; un PATCH `{}` llega a Prisma.

### LOW / NIT

- **LOW** — `dao.ts`: listado y count duplican los filtros (riesgo de drift).
- **LOW** — `service.ts`: guard `take <= 0` inalcanzable.
- **LOW** — `controller.ts`: JSDoc habla de tipos `IN/OUT`; el enum es `ENTRY/EXIT/TRANSFERENCE/ADJUSTMENT`.
- **LOW** — `routes.ts`: JSDoc/OpenAPI dice `/api/v1/inventory-movements` (plural), incoherente con el mount real.
- **NIT** — Cliente: `utils/schema.js` no valida `reason` ≤200 del server.
- **NIT** — `types.ts`: comentarios de `createInventoryMovement` mencionan "type (IN/OUT)".

### Reglas de negocio (invariantes)

| #   | Regla                                    | Cumple?                                |
| --- | ---------------------------------------- | -------------------------------------- |
| R1  | `quantity` entero > 0                    | ✅ Joi                                 |
| R2  | `type` ∈ enum `movementType`             | ✅ Joi + Prisma                        |
| R3  | `createdBy`/`createdOn` siempre al crear | ❌ service no los completa (C-1)       |
| R4  | `updatedBy`/`updatedOn` al editar        | ❌ service/controller no los completan |
| R5  | Movimiento afecta `stock.quantity`       | ❌ no implementado (H-2)               |
| R6  | EXIT no permitido sin stock suficiente   | ❌ no validado                         |
| R7  | Filtro por rango de fechas               | ❌ ignorado (M-1)                      |
| R8  | Paginación acotada                       | ✅ `getSafePagination`                 |
| R9  | Mutaciones solo ADMIN/MANAGER            | ✅ RBAC por endpoint                   |
| R10 | Borrado con trazabilidad                 | ❌ delete físico                       |

---

## 14. Cobertura y Tests

- **Server**: sin tests propios de `inventoryMovement`; cobertura indirecta con `tests/integration/authorization/permission-guard-inventory.integration.test.ts`.
- **Client**: `InventoryMovementDatatable.ui.test.jsx` (+ snapshot). Sin tests de `InventoryMovementDialog`, `InventoryMovementFiltersForm`, `schema`.
- **E2E**: sin spec propia.

---

## 15. Seguridad y Permisos (detalle)

Permisos seedeados: `canViewInventory`, `canCreateInventory`, `canEditInventory`, `canDeleteInventory`. Roles: `ADMIN`, `MANAGER`, `USER` en GET; solo `ADMIN`, `MANAGER` en POST/PATCH/DELETE. `verifyRole`: ADMIN bypass; no-admin requiere rol + permiso (fail-closed). Sin gating de permisos en frontend.

---

## 16. Glosario

| Término               | Definición                                                    |
| --------------------- | ------------------------------------------------------------- |
| **Movimiento**        | Registro de entrada/salida/transferencia/ajuste de inventario |
| **ENTRY**             | Ingreso de unidades                                           |
| **EXIT**              | Salida de unidades                                            |
| **TRANSFERENCE**      | Transferencia (sin campo de almacén destino en el modelo)     |
| **ADJUSTMENT**        | Ajuste de inventario                                          |
| **purchaseId/saleId** | Vínculo opcional al documento de origen                       |

---

## 17. Apéndices

### Archivos (LOC)

```
SERVER: types.ts, dao.ts, service.ts, controller.ts, routes.ts (210),
        schemas/inventoryMovement.joi.ts
CLIENT: api/inventoryMovementAPI.js (51), pages/InventoryMovement.jsx (349),
        InventoryMovementDatatable.jsx (72), InventoryMovementDialog.jsx (306),
        InventoryMovementFiltersForm.jsx (290), utils/schema.js (34), utils/enums.js (13)
```

### Middleware Stack (global, app.ts)

`helmet` → `permissions-policy` → `express.urlencoded` → `express.json` → `cookieParser` → `cors` → `telemetry` → `csrfConditional` en `/api/v1` → rutas → 404 → `sentry` → `errorHandler`. Router de inventoryMovement: `verifyToken` global + RBAC/Joi por ruta.

### Referencias

- `docs/application-context.md` §4, §8
- `apps/server/prisma/schema.prisma:510-536`
- `apps/server/src/modules/stock/` (efecto en stock no implementado)
- `apps/server/src/modules/purchase/`, `apps/server/src/modules/sales/`
