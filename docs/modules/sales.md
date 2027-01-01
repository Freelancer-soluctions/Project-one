# Módulo: Sales (Ventas) — Server + Client

> Documentación técnica **actualizada** del módulo **Sales**.
> arc42 / C4 / IEEE 1016 · End-to-end (frontend → backend).
> Backend: `apps/server/src/modules/sales/` (TypeScript). Client: `apps/client/src/modules/sales/`.
> **Estado real**: CRUD + lifecycle operativos; creación no genera movimientos de inventario y el total confía en el cliente (ver §13). Última revisión: 2026-12-28.

---

## 1. Metadatos

| Campo            | Valor                                                                   |
| ---------------- | ----------------------------------------------------------------------- |
| **Módulo**       | `sales`                                                                 |
| **Estado real**  | Operativo con gaps de inventario y validación de total                  |
| **Path Server**  | `apps/server/src/modules/sales/` (`.ts`)                                |
| **Path Client**  | `apps/client/src/modules/sales/` (`.jsx`, `.js`)                        |
| **Base URL API** | `/api/v1/sales`                                                         |
| **Mounted at**   | `apps/server/src/routes/v1/index.ts:44` → `router.use('/sales', sales)` |

---

## 2. Introducción y Objetivos

Gestión de **ventas** con cliente, líneas de detalle (`productId`, `quantity`, `price`), total, método de pago, número de factura y ciclo de vida `PENDING → PAID → REFUNDED` (o `CANCELLED` desde `PENDING`).

**Funcionalidades previstas:**

- Listado paginado con filtros (`clientId`, `status`, rango de fechas, rango de total).
- Alta con detalle, edición parcial y borrado de venta/detalle.
- Transición de estado con guardas (`assertValidSaleTransition`), `paidAt` al pasar a `PAID`, movimientos compensatorios de inventario al cancelar/reembolsar.
- Factura única (`invoiceNumber` UNIQUE).

**Funcionalidades operativas hoy:** CRUD, listado filtrado y transiciones con guarda optimista (409 si cambió el estado). La creación **no descuenta stock ni crea `inventoryMovement`**; la reversión solo compensa movimientos preexistentes.

---

## 3. Contexto y Alcance

```
[Admin/Manager/User] ──JWT+CSRF──▶ sales ──▶ /api/v1/sales
                                     ├── N:1 ──▶ clients (clientId)
                                     ├── 1:N ──▶ saleDetail
                                     ├── N:1 ──▶ users (createdBy/updatedBy)
                                     └── 1:N ──▶ inventoryMovement (saleId)
```

**In-Scope**: CRUD de ventas y detalles, filtros, transición de estado, reversión de movimientos al cancelar/reembolsar, RBAC.
**Out-of-Scope**: facturación electrónica/impuestos, cobros parciales, descuento de stock en creación (no implementado), conversión desde `clientOrder` (vive en `clientOrder`).

---

## 4. Restricciones

| ID   | Restricción                                                                                 |
| ---- | ------------------------------------------------------------------------------------------- |
| C-01 | PostgreSQL + Prisma ORM                                                                     |
| C-02 | Express + React + RTK Query                                                                 |
| C-03 | `verifyToken` en todo el router                                                             |
| C-04 | Roles: ADMIN, MANAGER, USER en GET/POST/PATCH/status; **ADMIN/MANAGER** en DELETE           |
| C-05 | Permisos `canViewSale`, `canCreateSale`, `canEditSale`, `canDeleteSale`                     |
| C-06 | `status` inicial siempre `PENDING` (no aceptado en create)                                  |
| C-07 | Lifecycle: `PENDING→{PAID,CANCELLED}`, `PAID→{REFUNDED}`, `CANCELLED`/`REFUNDED` terminales |
| C-08 | `paymentMethod` ∈ CASH/CARD/TRANSFER/OTHER; `invoiceNumber` UNIQUE ≤50                      |
| C-09 | Paginación con `getSafePagination` (cap 100)                                                |

---

## 5. Stack Tecnológico

Express, Prisma (`$transaction`, Decimal), PostgreSQL, Joi, React, RTK Query, React Hook Form + Zod, date-fns, react-i18next, shadcn/ui.

---

## 6. Arquitectura del Módulo

```
apps/server/src/modules/sales/
├── types.ts                    # SaleRecord, SaleListItem, SaleInput, transiciones
├── dao.ts                      # listado + count, create/patch, transición con guarda, reversión
├── service.ts                  # paginación, armado de payload, transición de estado
├── controller.ts               # 6 handlers
├── routes.ts                   # 6 rutas + RBAC + Joi
├── schemas/sales.joi.ts        # filters, create, update, status
└── sales-service-status.unit.test.ts

apps/client/src/modules/sales/
├── api/salesAPI.js             # 6 endpoints RTK Query (tag 'Sales')
├── pages/Sales.jsx             # 652 LOC
├── components/SalesDatatable.jsx, SalesDialog.jsx (913 LOC), SalesFiltersForm.jsx
└── utils/schema.js
```

---

## 7. Building Blocks — Server

### Router (routes.ts)

Middleware global: `router.use(verifyToken)`.

| Método | Ruta          | Middlewares                                                                                          | Handler                |
| ------ | ------------- | ---------------------------------------------------------------------------------------------------- | ---------------------- |
| GET    | `/`           | RBAC `{ADMIN,MANAGER,USER + canViewSale}` → `validateQueryParams(saleFiltersSchema)`                 | `getAllSales`          |
| POST   | `/`           | RBAC `{ADMIN,MANAGER,USER + canCreateSale}` → `validateSchema(saleCreateSchema)`                     | `createSale`           |
| PATCH  | `/:id`        | RBAC `{ADMIN,MANAGER,USER + canEditSale}` → `validatePathParam` → `validateSchema(saleUpdateSchema)` | `patchSaleById`        |
| PATCH  | `/:id/status` | RBAC `{ADMIN,MANAGER,USER + canEditSale}` → `validatePathParam` → `validateSchema(saleStatusSchema)` | `transitionSaleStatus` |
| DELETE | `/:id`        | RBAC `{ADMIN,MANAGER + canDeleteSale}` → `validatePathParam`                                         | `deleteSaleById`       |
| DELETE | `detail/:id`  | RBAC `{ADMIN,MANAGER + canDeleteSale}` → `validatePathParam`                                         | `deleteSaleDetailById` |

### Controller (controller.ts)

- `getAllSales(req.safeQuery)` → `200 { dataList, total }`.
- `createSale(req.body + createdBy: req.userId)` → `201`.
- `patchSaleById(id, body + updatedBy: req.userId)` → `200`.
- `transitionSaleStatus(id, body + updatedBy: req.userId)` → `200`.
- `deleteSaleById(id)` / `deleteSaleDetailById(id)` → `200`.

### Service (service.ts)

- `getAllSales(filters)`: normaliza `clientId` a número, `getSafePagination`, DAO.
- `createSale(data)`: arma `{ clientId, total, details, createdBy, createdOn, paymentMethod?, invoiceNumber? }`; delega (no recalcula total ni movimientos).
- `patchSaleById(id, data)`: payload parcial limpio (elimina `undefined`), `updatedOn`, `updatedBy`; DAO reemplaza detalles si vienen.
- `transitionSaleStatus(id, data)`: busca venta actual (404), valida transición con `assertValidSaleTransition` (400), idempotencia si reenvía mismo estado (actualiza pago/factura si vienen), `PAID` añade `paidAt = new Date()`, `CANCELLED`/`REFUNDED` llama a `transitionSaleWithReversalDao` (transacción con `updateMany` guardado por estado + reversión de movimientos ligados).
- `deleteSaleById` / `deleteSaleDetailById`: borrado físico.

### DAO (dao.ts)

- `getAllSales`: `sale.findMany` con filtros (`clientId`, `status`, rango `createdOn`, `total` min/max) + `count`; includes de cliente/detalles/usuarios.
- `createSale`: `sale.create` con `saleDetail.create` (connect producto), `userSaleCreated`, `client`.
- `patchSaleById`: en transacción lógica: si vienen `details`, `saleDetail.deleteMany` + `create`; `userSaleUpdated.connect`; `sale.update`.
- `findSaleById`: `findUnique`.
- `transitionSaleStatus`: `$transaction` con `updateMany({ where: { id, status: currentStatus } })`; count 0 → `409 'Sale status changed, reload and retry'`.
- `transitionSaleWithReversal`: `$transaction` que actualiza estado y llama `reverseLinkedMovements(tx, sale.inventoryMovement, ...)` (`utils/inventory/reversal.ts`).
- `deleteSaleById`: borra `saleDetail` y luego `sale`. `deleteSaleDetailById`: `saleDetail.delete`.

### Tipos (types.ts)

`SaleRecord`, `SaleDetailRecord`, `SaleListItem`, `SaleListFilters`, `SalesQuery`, `SaleDetailInput`, `SaleCreateData`, `SalePatchData`, `SaleInput`, `SaleStatusTransitionInput`, `SaleStatusUpdateData`.

### Validación Joi (schemas/sales.joi.ts)

```ts
saleFiltersSchema: clientId?, status? (PENDING|PAID|CANCELLED|REFUNDED), startDate?/endDate?,
                   minTotal?/maxTotal? (≥0), page (1..1000), limit (1..100)
saleCreateSchema:  clientId req, total (≥0 req), paymentMethod? (CASH|CARD|TRANSFER|OTHER|null),
                   invoiceNumber? (≤50/null), details (min 1: productId, quantity≥1, price≥0) req
saleUpdateSchema:  todo opcional; details parcial opcional
saleStatusSchema:  status req, paymentMethod?, invoiceNumber?
```

---

## 8. Building Blocks — Client

### RTK Query (api/salesAPI.js)

Tag `Sales`. Endpoints: `getAllSales` (`GET /sales` params), `createSale` (`POST /sales/`), `updateSaleById` (`PATCH /sales/:id`), `transitionSaleStatus` (`PATCH /sales/:id/status`), `deleteSaleById` (`DELETE /sales/:id`), `deleteSaleDetailById` (`DELETE /sales/detail/:id`).

### Páginas y componentes

- **pages/Sales.jsx** (652 LOC): listado paginado, filtros, diálogo y acciones de transición (pagar/cancelar/reembolsar), alertas.
- **SalesDialog.jsx** (913 LOC): formulario alta/edición con cliente, líneas de detalle y total.
- **SalesDatatable.jsx** (93 LOC): tabla de ventas.
- **SalesFiltersForm.jsx** (328 LOC): filtros `clientId`, `status`, `fromDate`/`toDate` (mapeados a `startDate`/`endDate` ISO date-only en submit), `minTotal`, `maxTotal`.

### Utils

- `schema.js` (101 LOC): `SaleSchema` Zod (`clientId` string, `total` string→number `.int() ≥0`, `paymentMethod?`, `invoiceNumber? ≤50`, `details[]` con `productId` string, `quantity` int ≥1, `price` int ≥0) y `SalesFiltersSchema` con refinements `fromDate <= toDate` y `minTotal <= maxTotal`.

---

## 9. Modelo de Datos

### `sale` (schema.prisma:597-619)

| Columna         | Tipo           | Constraints / default |
| --------------- | -------------- | --------------------- |
| `id`            | Int            | PK autoincrement      |
| `clientId`      | Int            | FK → clients.id       |
| `total`         | Decimal        | Decimal(18,2)         |
| `status`        | saleStatus     | default `PENDING`     |
| `paymentMethod` | paymentMethod? |                       |
| `paidAt`        | DateTime?      |                       |
| `invoiceNumber` | String?        | UNIQUE VarChar(50)    |
| `createdBy`     | Int            | FK → users.id         |
| `createdOn`     | DateTime       | Timestamp(3)          |
| `updatedBy`     | Int?           | FK → users.id         |
| `updatedOn`     | DateTime?      | Timestamp(3)          |

Índice `@@index([status, createdOn])`.

### `saleDetail` (schema.prisma:636-645)

`id`, `saleId` FK (`onDelete: Cascade`), `productId` FK, `quantity` Int, `price` Decimal(18,2).

### `enum saleStatus` (539-544) y `enum paymentMethod` (553-558)

`saleStatus`: PENDING, PAID, CANCELLED, REFUNDED. `paymentMethod`: CASH, CARD, TRANSFER, OTHER.

### Relaciones

`sale` N:1 `clients` (`saleClient`), N:1 `users` (`userSaleCreated`/`userSaleUpdated`), 1:N `saleDetail` (Cascade), 1:N `inventoryMovement` (`inventoryMovementSale`), 1:N `clientOrder` (pedidos convertidos).

---

## 10. Contratos de API

Base `/api/v1` · Auth Bearer · CSRF en mutaciones.

### `GET /sales`

Query (whitelist): `clientId?`, `status?`, `startDate?`/`endDate?` (ISO), `minTotal?`/`maxTotal?`, `page?` 1..1000, `limit?` 1..100 (default 20).
`200` → `{ dataList: [sale con cliente/detalles/usuarios], total }`.

### `POST /sales`

Body: `{ clientId, total (≥0), paymentMethod?, invoiceNumber?, details: [{ productId, quantity≥1, price≥0 }] (min 1) }`. `status` no se acepta (siempre PENDING).
`201` → venta creada · `400` · `401` · `403` · `409` (invoiceNumber duplicado, no mapeado).

### `PATCH /sales/:id`

Path numérico. Body parcial (`clientId?`, `total?`, `paymentMethod?`, `invoiceNumber?`, `details?`). `200` → venta actualizada · `400` · `401` · `403` · `404`/`204`.

### `PATCH /sales/:id/status`

Body: `{ status: PENDING|PAID|CANCELLED|REFUNDED, paymentMethod?, invoiceNumber? }`.
`200` → venta actualizada · `400` transición inválida (`Invalid sale status transition from X to Y`) · `404` venta no encontrada · `409` estado cambió concurrentemente.

### `DELETE /sales/:id` · `DELETE /sales/detail/:id`

Solo ADMIN/MANAGER. `200` → eliminado · `401` · `403` · `404`.

---

## 11. Validación

### Joi (Server) — `schemas/sales.joi.ts`

Como en §7; `allowUnknown:false` estricto. `startDate`/`endDate` ISO; `minTotal`/`maxTotal` ≥0 (sin cross-check `min<=max`).

### Zod (Client) — `utils/schema.js`

`SaleSchema`: `total` y `price` transformados a número **entero** (`.int()`), `quantity` int ≥1, `details` min 1; `SalesFiltersSchema` refina rangos.

**Mismatches conocidos:**

- El cliente exige `total` y `price` enteros; el servidor acepta decimales (`Decimal(18,2)`). Ventas con céntimos no pasan el formulario (H-2).
- `clientId`/`productId` se envían como string; Joi exige enteros → 400 si no se convierten al adaptar.

---

## 12. Seguridad

**Limpio (verificado):**

- Auth: `router.use(verifyToken)`.
- Authz: RBAC por endpoint; mutaciones destructivas (DELETE) restringidas a ADMIN/MANAGER; fail-closed.
- Sin SQL crudo (Prisma).
- Path param validado (`validatePathParam`).
- `createdBy`/`updatedBy` desde JWT (`req.userId`).
- Transición con guarda optimista dentro de `$transaction` (evita doble transición).
- Reversión de inventario y cambio de estado en la misma transacción.

**Hallazgos:**

- **[HIGH] A04** — `createSale` confía en `total` enviado por el cliente sin recalcularlo desde `details`: un usuario puede fijar un total arbitrario distinto de `sum(quantity × price)` (integridad financiera).
- **[MEDIUM] A04** — `createSale`/`patchSaleById` no crean/ajustan `inventoryMovement` ni descuentan stock al vender; el inventario no refleja las ventas.
- **[LOW] A01** — bypass admin en `verifyRole.ts` por `isAdmin`/`roleId===1`/`jwtId===1`.
- **[MEDIUM] A04** — rate limiter general no registrado.
- **[LOW] A01** — borrado físico de ventas sin auditoría (`deleteSaleById` elimina detalles y venta sin log; no elimina movimientos ligados).

---

## 13. Bugs y Deuda Técnica (estado real)

### CRITICAL

Ninguno identificado.

### HIGH

**H-1 — `total` no se calcula server-side; se acepta el valor del cliente** `[domain:invariant]`
`saleCreateSchema` exige `total` y el service lo pasa tal cual (`total: Number(data.total)`); no se verifica contra `details`. Un cliente puede crear una venta con total 1 cuando las líneas suman 1000. Fix: calcular `total` desde `details` con Decimal (como hace `orderLifecycle.computeDetailsTotal`) e ignorar el del cliente; idem en PATCH con detalles.

**H-2 — El cliente rechaza totales/precios decimales** `[correctness]`
`apps/client/src/modules/sales/utils/schema.js`: `total` y `details[].price` usan `.int()`. El dominio es `Decimal(18,2)` → ventas con céntimos no se pueden guardar desde la UI. Fix: permitir 2 decimales (múltiplo de 0.01) en ambos campos.

**H-3 — La creación de venta no descuenta inventario ni registra movimientos** `[domain:invariant]`
`dao.createSale` solo crea `sale` + `saleDetail`; no crea `inventoryMovement` de salida ni actualiza `stock`. La cancelación/reembolso revierte los movimientos ligados (`reverseLinkedMovements`), pero no hay movimientos ligados a una venta creada por este módulo. Fix: en la misma transacción de creación, descontar stock/crear movimientos `EXIT` con `saleId`.

### MEDIUM

- **M-1** `[correctness]` — `saleFiltersSchema`: `minTotal`/`maxTotal` sin validación cruzada (`min <= max`); el cliente sí refina, la API no.
- **M-2** `[correctness]` — `patchSaleById` permite editar una venta en estado terminal (`CANCELLED`/`REFUNDED`/`PAID`) y reemplazar detalles sin validar lifecycle ni afectar inventario.
- **M-3** `[correctness]` — `deleteSaleById`: no usa transacción; borra detalles primero y venta después; si hay `inventoryMovement` ligados, FK puede bloquear; tampoco revierte stock.
- **M-4** `[correctness]` — `invoiceNumber` UNIQUE: colisión P2002 no mapeada a 409 con mensaje amigable.
- **M-5** `[domain:audit]` — borrado físico de venta/detalle sin auditoría; `patchSaleById` reemplaza detalles sin historial.

### LOW / NIT

- **LOW** — `service.getAllSales`: `clientId: Number(filters.clientId)` convierte `undefined` en `NaN`; el DAO lo ignora si es falsy, pero puede filtrar raro si llega `''`.
- **LOW** — `service.transitionSaleStatus`: reenviar el mismo estado con `paymentMethod`/`invoiceNumber` se persiste correctamente, pero no actualiza `updatedOn` en el no-op sin pago.
- **LOW** — `routes.ts`: `delete '/detail/:id'` sería más limpio como `/:id/details/:detailId`; ruta relativa sin barra inicial funciona pero es ambigua.
- **NIT** — `service.ts`: JSDoc de transición menciona `paidAt` automático y cancelación; no documenta `REFUNDED` en algunos lugares.
- **NIT** — `types.ts`: `SaleInput.createdBy`/`updatedBy` mezclan contrato de controller con input.

### Reglas de negocio (invariantes)

| #   | Regla                                                       | Cumple?                                                             |
| --- | ----------------------------------------------------------- | ------------------------------------------------------------------- |
| R1  | Status inicial PENDING                                      | ✅ default Prisma + Joi sin status                                  |
| R2  | Transiciones válidas: PENDING→PAID/CANCELLED; PAID→REFUNDED | ✅ `assertValidSaleTransition`                                      |
| R3  | CANCELLED/REFUNDED terminales                               | ✅ mapa de transiciones                                             |
| R4  | Reenviar mismo estado es idempotente                        | ✅ service no-op                                                    |
| R5  | `paidAt` se fija al pasar a PAID                            | ✅ service                                                          |
| R6  | Cancelar/reembolsar revierte inventario                     | ⚠️ revierte movimientos ligados; la venta no crea movimientos (H-3) |
| R7  | `total` = suma de detalles                                  | ❌ no validado (H-1)                                                |
| R8  | `invoiceNumber` único                                       | ✅ UNIQUE BD (error sin mapear)                                     |
| R9  | `createdBy`/`updatedBy` del token                           | ✅ controller                                                       |
| R10 | Borrado con trazabilidad                                    | ❌ hard delete                                                      |

---

## 14. Cobertura y Tests

- **Server**: `sales-service-status.unit.test.ts`, `tests/integration/sales/sales-purchase-status.integration.test.ts`.
- **Client**: `SalesDatatable.ui.test.jsx` (+ snapshot). Sin tests de `SalesDialog`, `SalesFiltersForm`, `schema`.
- **E2E**: sin spec propia.

---

## 15. Seguridad y Permisos (detalle)

Permisos seedeados: `canViewSale`, `canCreateSale`, `canEditSale`, `canDeleteSale`. Roles: `ADMIN`, `MANAGER`, `USER` en GET/POST/PATCH/status; `ADMIN`, `MANAGER` en DELETE. `verifyRole`: ADMIN bypass; no-admin requiere rol + permiso (fail-closed). Sin gating de permisos en frontend.

---

## 16. Glosario

| Término           | Definición                                                  |
| ----------------- | ----------------------------------------------------------- |
| **sale**          | Venta con cliente, total y líneas                           |
| **saleDetail**    | Línea de venta (`productId`, `quantity`, `price`)           |
| **saleStatus**    | PENDING / PAID / CANCELLED / REFUNDED                       |
| **paymentMethod** | CASH / CARD / TRANSFER / OTHER                              |
| **Reversión**     | Movimientos compensatorios al cancelar/reembolsar una venta |
| **paidAt**        | Marca de pago fijada al pasar a PAID                        |

---

## 17. Apéndices

### Archivos (LOC)

```
SERVER: types.ts, dao.ts, service.ts, controller.ts, routes.ts,
        schemas/sales.joi.ts, sales-service-status.unit.test.ts
CLIENT: api/salesAPI.js (76), pages/Sales.jsx (652), SalesDatatable.jsx (93),
        SalesDialog.jsx (913), SalesFiltersForm.jsx (328), utils/schema.js (101)
```

### Middleware Stack (global, app.ts)

`helmet` → `permissions-policy` → `express.urlencoded` → `express.json` → `cookieParser` → `cors` → `telemetry` → `csrfConditional` en `/api/v1` → rutas → 404 → `sentry` → `errorHandler`. Router de sales: `verifyToken` global + RBAC/Joi por ruta.

### Referencias

- `docs/application-context.md` §4, §8
- `apps/server/prisma/schema.prisma:539-645`
- `apps/server/src/utils/lifecycle/salePurchase.ts`, `apps/server/src/utils/inventory/reversal.ts`
- `apps/server/src/modules/purchase/` (mismo lifecycle), `apps/server/src/modules/clientOrder/` (conversión)
