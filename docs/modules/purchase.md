# Módulo: Purchase (Compras) — Server + Client

> Documentación técnica **actualizada** del módulo **Purchase**.
> arc42 / C4 / IEEE 1016 · End-to-end (frontend → backend).
> Backend: `apps/server/src/modules/purchase/` (TypeScript). Client: `apps/client/src/modules/purchase/`.
> **Estado real**: CRUD + lifecycle operativos; creación no genera inventario y total viene del cliente (ver §13). Última revisión: 2026-12-28.

---

## 1. Metadatos

| Campo            | Valor                                                                          |
| ---------------- | ------------------------------------------------------------------------------ |
| **Módulo**       | `purchase`                                                                     |
| **Estado real**  | Operativo con gaps de inventario, total y ruta duplicada                       |
| **Path Server**  | `apps/server/src/modules/purchase/` (`.ts`)                                    |
| **Path Client**  | `apps/client/src/modules/purchase/` (`.jsx`, `.js`)                            |
| **Base URL API** | `/api/v1/purchases`                                                            |
| **Mounted at**   | `apps/server/src/routes/v1/index.ts:46` → `router.use('/purchases', purchase)` |

---

## 2. Introducción y Objetivos

Gestión de **compras a proveedores** con proveedor, líneas de detalle (`productId`, `quantity`, `price`), total, método de pago, número de factura (único por proveedor) y lifecycle `PENDING → RECEIVED → PAID` (o `CANCELLED` hasta `RECEIVED`).

**Funcionalidades previstas:**

- Listado paginado con filtros (`providerId`, `status`, rango de fechas, rango de total).
- Alta con detalle, edición parcial y borrado de compra/detalle.
- Transición de estado con guardas (`assertValidPurchaseTransition`), `paidAt` al pasar a `PAID`, movimientos compensatorios de inventario al cancelar.
- Factura única por proveedor (`@@unique([providerId, invoiceNumber])`).

**Funcionalidades operativas hoy:** CRUD, listado filtrado y transiciones con guarda optimista. La creación **no genera `inventoryMovement` ni incrementa stock**; la reversión solo compensa movimientos preexistentes.

---

## 3. Contexto y Alcance

```
[Admin/Manager] ──JWT+CSRF──▶ purchase ──▶ /api/v1/purchases
                                     ├── N:1 ──▶ productProviders (providerId)
                                     ├── 1:N ──▶ purchaseDetail ──▶ products
                                     ├── N:1 ──▶ users (createdBy/updatedBy)
                                     └── 1:N ──▶ inventoryMovement (purchaseId)
```

**In-Scope**: CRUD de compras/detalles, filtros, transición de estado, reversión de movimientos al cancelar, RBAC.
**Out-of-Scope**: facturación/impuestos, pagos parciales, incremento de stock en creación (no implementado), conversión desde `providerOrder` (vive en `providerOrder`).

---

## 4. Restricciones

| ID   | Restricción                                                                                           |
| ---- | ----------------------------------------------------------------------------------------------------- |
| C-01 | PostgreSQL + Prisma ORM                                                                               |
| C-02 | Express + React + RTK Query                                                                           |
| C-03 | `verifyToken` en todo el router                                                                       |
| C-04 | Roles: **ADMIN, MANAGER** en todos los endpoints (+ permisos `can*Purchase`)                          |
| C-05 | `status` inicial siempre `PENDING` (no aceptado en create)                                            |
| C-06 | Lifecycle: `PENDING→{RECEIVED,CANCELLED}`, `RECEIVED→{PAID,CANCELLED}`, `PAID`/`CANCELLED` terminales |
| C-07 | `paymentMethod` ∈ CASH/CARD/TRANSFER/OTHER; `invoiceNumber` ≤50, único por proveedor                  |
| C-08 | Paginación con `getSafePagination` (cap 100)                                                          |

---

## 5. Stack Tecnológico

Express, Prisma (`$transaction`, Decimal), PostgreSQL, Joi, React, RTK Query, React Hook Form + Zod, date-fns, react-i18next, shadcn/ui.

---

## 6. Arquitectura del Módulo

```
apps/server/src/modules/purchase/
├── types.ts                    # PurchaseRecord, PurchaseListItem, inputs, transiciones
├── dao.ts                      # listado + count, create/patch, transición con guarda, cancelación con reversión
├── service.ts                  # paginación, armado de payload, transición de estado
├── controller.ts               # 7 handlers
├── routes.ts                   # 7 rutas (DELETE '/:id' duplicado) + RBAC + Joi
└── schemas/purchase.joi.ts     # create, update, filters, status

apps/client/src/modules/purchase/
├── api/purchaseAPI.js          # 6 endpoints RTK Query (tag 'Purchases')
├── pages/Purchase.jsx          # 660 LOC
├── components/PurchaseDatatable.jsx, PurchaseDialog.jsx (920 LOC), PurchaseFiltersForm.jsx
└── utils/schema.js
```

---

## 7. Building Blocks — Server

### Router (routes.ts)

Middleware global: `router.use(verifyToken)`. Todos los endpoints exigen roles `ADMIN`/`MANAGER` + permiso correspondiente.

| Método | Ruta          | Middlewares                                                                           | Handler                             |
| ------ | ------------- | ------------------------------------------------------------------------------------- | ----------------------------------- |
| GET    | `/`           | RBAC `canViewPurchase` → `validateQueryParams(purchaseFiltersSchema)`                 | `getAllPurchases`                   |
| POST   | `/`           | RBAC `canCreatePurchase` → `validateSchema(purchaseCreateSchema)`                     | `createPurchase`                    |
| PATCH  | `/:id`        | RBAC `canEditPurchase` → `validatePathParam` → `validateSchema(purchaseUpdateSchema)` | `patchPurchaseById`                 |
| PATCH  | `/:id/status` | RBAC `canEditPurchase` → `validatePathParam` → `validateSchema(purchaseStatusSchema)` | `transitionPurchaseStatus`          |
| DELETE | `/:id`        | RBAC `canDeletePurchase` → `validatePathParam`                                        | `deletePurchaseById`                |
| DELETE | `/:id` (dup)  | RBAC `canDeletePurchase` → `validatePathParam`                                        | `deletePurchaseById` (inalcanzable) |
| DELETE | `detail/:id`  | RBAC `canDeletePurchase` → `validatePathParam`                                        | `deletePurchaseDetailById`          |

### Controller (controller.ts)

- `getAllPurchases(req.safeQuery)` → `200 { dataList, total }`.
- `createPurchase(req.body + createdBy: req.user['id'])` → `201`.
- `patchPurchaseById(id, req.body + updatedBy: req.user['id'])` → `200`.
- `transitionPurchaseStatus(id, req.body + updatedBy: req.user['id'])` → `200`.
- `deletePurchaseById(id)`, `deletePurchaseDetailById(id)` → `200`.

### Service (service.ts)

- `getAllPurchases(filters)`: `getSafePagination`, guard `take > 0`, DAO.
- `createPurchase(data)`: añade `createdOn = data.createdOn ?? new Date()`; delegación (no recalcula total ni movimientos).
- `patchPurchaseById(id, data)`: delegación al DAO.
- `transitionPurchaseStatus(id, data)`: busca compra (404), `assertValidPurchaseTransition` (400), idempotencia si mismo estado (persistiendo pago/factura si vienen), `PAID` añade `paidAt`, `CANCELLED` llama a `cancelPurchaseWithReversalDao` (transacción con guarda de estado + reversión).
- `deletePurchaseById`, `deletePurchaseDetailById`: borrado físico.

### DAO (dao.ts)

- `getAllPurchases`: `purchase.findMany` con filtros + `count`; includes de proveedor, detalles, usuarios.
- `createPurchase`: `purchase.create` con `purchaseDetail.create` (detalles crudos), include proveedor/detalles/producto.
- `patchPurchaseById`: update de campos escalares; si vienen `details`, `deleteMany` + `create` (dos updates separados, sin transacción); devuelve `findUnique` con includes.
- `findPurchaseById`: `findUnique`.
- `transitionPurchaseStatus`: `$transaction` con `updateMany({ where: { id, status: currentStatus } })`; count 0 → `409 'Purchase status changed, reload and retry'`.
- `cancelPurchaseWithReversal`: `$transaction` que pasa a `CANCELLED` y llama `reverseLinkedMovements(tx, purchase.inventoryMovement, ...)`.
- `deletePurchaseById`: borra `purchaseDetail` y luego `purchase`. `deletePurchaseDetailById`: `purchaseDetail.delete`.

### Tipos (types.ts)

`PurchaseRecord`, `PurchaseDetailRecord`, `PurchaseListItem`, `PurchaseListFilters`, `PurchasesQuery`, `PurchasesPage`, `PurchaseDetailInput`, `PurchaseCreateData`, `PurchasePatchData`, `PurchaseInput`, `PurchaseStatusTransitionInput`, `PurchaseStatusUpdateData`.

### Validación Joi (schemas/purchase.joi.ts)

```ts
purchaseCreateSchema: providerId req, total (≥0 req), paymentMethod?, invoiceNumber? (≤50/null),
                      details (min 1: productId, quantity≥1, price≥0) req
purchaseUpdateSchema: parcial
purchaseFiltersSchema: providerId?, status? (PENDING|RECEIVED|PAID|CANCELLED), startDate?/endDate?,
                       minTotal?/maxTotal? (≥0), limit (1..100), page (1..1000)
purchaseStatusSchema: status req, paymentMethod?, invoiceNumber?
```

---

## 8. Building Blocks — Client

### RTK Query (api/purchaseAPI.js)

Tag `Purchases`. Endpoints: `getAllPurchases` (`GET /purchases` params), `createPurchase` (`POST /purchases/`), `updatePurchaseById` (`PATCH /purchases/:id`), `transitionPurchaseStatus` (`PATCH /purchases/:id/status`), `deletePurchaseById` (`DELETE /purchases/:id`), `deletePurchaseDetailById` (`DELETE /purchases/detail/:id`).

### Páginas y componentes

- **pages/Purchase.jsx** (660 LOC): listado paginado, filtros, diálogo y acciones de transición (recibir/pagar/cancelar), alertas.
- **PurchaseDialog.jsx** (920 LOC): formulario alta/edición con proveedor, líneas de detalle y total.
- **PurchaseDatatable.jsx** (93 LOC): tabla de compras.
- **PurchaseFiltersForm.jsx** (330 LOC): filtros `providerId`, `status`, `fromDate`/`toDate` (mapeados a `startDate`/`endDate`), `minTotal`, `maxTotal`.

### Utils (utils/schema.js)

`PurchaseSchema` Zod: `providerId` string, `total` string→number `.int() ≥0`, `paymentMethod?`, `invoiceNumber? ≤50`, `details[]` con `productId` string, `quantity` int ≥1, `price` int ≥0; `PurchaseFiltersSchema` con refinements de fecha y total.

---

## 9. Modelo de Datos

### `purchase` (schema.prisma:561-596)

| Columna         | Tipo           | Constraints / default    |
| --------------- | -------------- | ------------------------ |
| `id`            | Int            | PK autoincrement         |
| `providerId`    | Int            | FK → productProviders.id |
| `total`         | Decimal        | Decimal(18,2)            |
| `status`        | purchaseStatus | default `PENDING`        |
| `paymentMethod` | paymentMethod? |                          |
| `paidAt`        | DateTime?      |                          |
| `invoiceNumber` | String?        | VarChar(50)              |
| `createdBy`     | Int            | FK → users.id            |
| `createdOn`     | DateTime       | Timestamp(3)             |
| `updatedBy`     | Int?           | FK → users.id            |
| `updatedOn`     | DateTime?      | Timestamp(3)             |

`@@unique([providerId, invoiceNumber])` (RN-SP-006), `@@index([status, createdOn])` (RN-SP-008).

### `purchaseDetail` (schema.prisma:576-584)

`id`, `purchaseId` FK (Cascade), `productId` FK, `quantity` Int, `price` Decimal(18,2).

### `enum purchaseStatus` (schema.prisma:546-551) y `paymentMethod` (553-558)

`purchaseStatus`: PENDING, RECEIVED, PAID, CANCELLED. `paymentMethod`: CASH, CARD, TRANSFER, OTHER.

### Relaciones

`purchase` N:1 `productProviders` (`purchaseProvider`), N:1 `users` (`userPurchaseCreated`/`Updated`), 1:N `purchaseDetail` (Cascade), 1:N `inventoryMovement` (`inventoryMovementPurchase`), 1:N `providerOrder` (pedidos convertidos).

---

## 10. Contratos de API

Base `/api/v1` · Auth Bearer · CSRF en mutaciones. Roles permitidos: ADMIN, MANAGER.

### `GET /purchases`

Query (whitelist): `providerId?`, `status?`, `startDate?`/`endDate?`, `minTotal?`/`maxTotal?`, `limit?` 1..100, `page?` 1..1000.
`200` → `{ dataList: [purchase con proveedor/detalles/usuarios], total }`.

### `POST /purchases`

Body: `{ providerId, total (≥0), paymentMethod?, invoiceNumber?, details: [{ productId, quantity≥1, price≥0 }] (min 1) }`.
`201` → compra creada con includes · `400` · `401` · `403` · `409` (factura duplicada no mapeada).

### `PATCH /purchases/:id`

Path numérico. Body parcial; `details` reemplaza líneas. `200` → compra actualizada · `400` · `401` · `403` · `404`.

### `PATCH /purchases/:id/status`

Body: `{ status: PENDING|RECEIVED|PAID|CANCELLED, paymentMethod?, invoiceNumber? }`.
`200` → actualizada · `400` transición inválida `Invalid purchase status transition from X to Y` · `404` · `409` estado cambió.

### `DELETE /purchases/:id` · `DELETE /purchases/detail/:id`

`200` → eliminado · `401` · `403` · `404`.

---

## 11. Validación

### Joi (Server) — `schemas/purchase.joi.ts`

Como en §7; `allowUnknown:false` estricto. `startDate`/`endDate` ISO; `minTotal`/`maxTotal` sin validación cruzada.

### Zod (Client) — `utils/schema.js`

`PurchaseSchema`: `total` y `price` transformados a número **entero** (`.int()`), `quantity` int ≥1, `details` min 1; `PurchaseFiltersSchema` con refinements de fecha y total.

**Mismatches conocidos:**

- Cliente exige `total`/`price` enteros; servidor admite decimales (`Decimal(18,2)`) (H-2).
- `providerId`/`productId` string en cliente vs Joi entero.

---

## 12. Seguridad

**Limpio (verificado):**

- Auth: `router.use(verifyToken)`.
- Authz: RBAC por endpoint; solo ADMIN/MANAGER; fail-closed.
- Sin SQL crudo (Prisma).
- Path param validado (`validatePathParam`).
- `createdBy`/`updatedBy` desde JWT (`req.user!['id']` en controller — mismo valor que `req.userId`).
- Transición con guarda optimista dentro de `$transaction`.
- Reversión de inventario y cancelación en la misma transacción.

**Hallazgos:**

- **[HIGH] A04** — `createPurchase` confía en `total` enviado por el cliente sin recalcularlo desde `details` (integridad financiera).
- **[MEDIUM] A04** — `createPurchase`/`patchPurchaseById` no crean `inventoryMovement` ni incrementan stock.
- **[LOW] A01** — bypass admin en `verifyRole.ts` por `isAdmin`/`roleId===1`/`jwtId===1`.
- **[MEDIUM] A04** — rate limiter general no registrado.
- **[LOW] A01** — borrado físico sin auditoría; `deletePurchaseById` no es transaccional.

---

## 13. Bugs y Deuda Técnica (estado real)

### CRITICAL

Ninguno identificado.

### HIGH

**H-1 — `total` no se calcula server-side; se acepta el valor del cliente** `[domain:invariant]`
`purchaseCreateSchema` exige `total` y `createPurchaseDao` lo persiste tal cual; no se compara con `sum(quantity × price)`. Fix: calcular con `Decimal` desde `details` (como en `orders/orderLifecycle.computeDetailsTotal`) e ignorar el total del cliente.

**H-2 — El cliente rechaza totales/precios decimales** `[correctness]`
`apps/client/src/modules/purchase/utils/schema.js`: `total` y `details[].price` usan `.int()`. El dominio es `Decimal(18,2)`; compras con céntimos no se guardan desde la UI. Fix: permitir 2 decimales (múltiplo de 0.01).

**H-3 — La creación de compra no incrementa inventario ni registra movimientos** `[domain:invariant]`
`dao.createPurchase` solo crea compra + detalles; no crea `inventoryMovement` `ENTRY` ni suma stock. `cancelPurchaseWithReversal` revierte movimientos ligados, pero no existen si la compra nació por este módulo. Fix: crear movimientos/sumar stock en la misma transacción al pasar a `RECEIVED` o al crear según regla de negocio.

### MEDIUM

- **M-1** `[correctness]` — `routes.ts`: `DELETE /:id` registrado dos veces (segundo inalcanzable, mismo JSDoc duplicado).
- **M-2** `[correctness]` — `patchPurchaseById` del DAO hace updates separados (escalares, `deleteMany` detalles, `create` detalles) **sin `$transaction`**; un fallo intermedio deja la compra sin detalles.
- **M-3** `[correctness]` — `purchaseFiltersSchema`: `minTotal`/`maxTotal` sin validación cruzada; `patchPurchaseById` permite editar compras en estado terminal y cambiar detalles sin lifecycle.
- **M-4** `[correctness]` — `@@unique([providerId, invoiceNumber])`: colisión P2002 no mapeada a 409.
- **M-5** `[domain:audit]` — borrado físico de compra/detalle sin auditoría; `deletePurchaseById` no es transaccional y no limpia movimientos ligados.

### LOW / NIT

- **LOW** — `controller.ts`: usa `req.user!['id']` (non-null assertion) en vez de `req.userId`; inconsistente con otros módulos.
- **LOW** — `service.transitionPurchaseStatus`: `CANCELLED` con pago/factura solo persiste si estado cambia.
- **LOW** — `routes.ts`: `delete 'detail/:id'` ruta relativa sin barra inicial.
- **NIT** — `purchase/service.ts`: JSDoc de transición menciona cancelación y compensación; no detalla `PAID` desde `RECEIVED`.
- **NIT** — `types.ts`: mezcla campos de controller con contrato de API.

### Reglas de negocio (invariantes)

| #   | Regla                                                             | Cumple?                                                                |
| --- | ----------------------------------------------------------------- | ---------------------------------------------------------------------- |
| R1  | Status inicial PENDING                                            | ✅ default Prisma + Joi sin status                                     |
| R2  | Transiciones: PENDING→RECEIVED/CANCELLED; RECEIVED→PAID/CANCELLED | ✅ `assertValidPurchaseTransition`                                     |
| R3  | PAID/CANCELLED terminales                                         | ✅ mapa de transiciones                                                |
| R4  | Reenviar mismo estado es idempotente                              | ✅ service                                                             |
| R5  | `paidAt` se fija al pasar a PAID                                  | ✅ service                                                             |
| R6  | Cancelar revierte inventario                                      | ⚠️ revierte movimientos ligados; la creación no crea movimientos (H-3) |
| R7  | `total` = suma de detalles                                        | ❌ no validado (H-1)                                                   |
| R8  | Factura única por proveedor                                       | ✅ `@@unique([providerId, invoiceNumber])` (sin mapeo 409)             |
| R9  | `createdBy`/`updatedBy` del token                                 | ✅ controller                                                          |
| R10 | Borrado con trazabilidad                                          | ❌ hard delete                                                         |

---

## 14. Cobertura y Tests

- **Server**: sin tests propios de `purchase`; cobertura indirecta con `tests/integration/sales/sales-purchase-status.integration.test.ts` y autorización.
- **Client**: `PurchaseDatatable.ui.test.jsx` (+ snapshot). Sin tests de `PurchaseDialog`, `PurchaseFiltersForm`, `schema`.
- **E2E**: sin spec propia.

---

## 15. Seguridad y Permisos (detalle)

Permisos seedeados: `canViewPurchase`, `canCreatePurchase`, `canEditPurchase`, `canDeletePurchase`. Roles admitidos: `ADMIN`, `MANAGER` (USER no). `verifyRole`: ADMIN bypass; no-admin requiere rol + permiso (fail-closed). Sin gating de permisos en frontend.

---

## 16. Glosario

| Término            | Definición                                         |
| ------------------ | -------------------------------------------------- |
| **purchase**       | Compra a proveedor con total y líneas              |
| **purchaseDetail** | Línea de compra (`productId`, `quantity`, `price`) |
| **purchaseStatus** | PENDING / RECEIVED / PAID / CANCELLED              |
| **paymentMethod**  | CASH / CARD / TRANSFER / OTHER                     |
| **Reversión**      | Movimientos compensatorios al cancelar una compra  |
| **paidAt**         | Marca de pago fijada al pasar a PAID               |

---

## 17. Apéndices

### Archivos (LOC)

```
SERVER: types.ts, dao.ts, service.ts, controller.ts, routes.ts,
        schemas/purchase.joi.ts
CLIENT: api/purchaseAPI.js (76), pages/Purchase.jsx (660), PurchaseDatatable.jsx (93),
        PurchaseDialog.jsx (920), PurchaseFiltersForm.jsx (330), utils/schema.js (103)
```

### Middleware Stack (global, app.ts)

`helmet` → `permissions-policy` → `express.urlencoded` → `express.json` → `cookieParser` → `cors` → `telemetry` → `csrfConditional` en `/api/v1` → rutas → 404 → `sentry` → `errorHandler`. Router de purchase: `verifyToken` global + RBAC/Joi por ruta.

### Referencias

- `docs/application-context.md` §4, §8
- `apps/server/prisma/schema.prisma:539-596`
- `apps/server/src/utils/lifecycle/salePurchase.ts`, `apps/server/src/utils/inventory/reversal.ts`
- `apps/server/src/modules/sales/`, `apps/server/src/modules/providerOrder/`
