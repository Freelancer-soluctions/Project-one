# Módulo: ProviderOrder (Pedidos a proveedor) — Server + Client

> Documentación técnica **actualizada** del módulo **ProviderOrder**.
> arc42 / C4 / IEEE 1016 · End-to-end (frontend → backend).
> Backend: `apps/server/src/modules/providerOrder/` (TypeScript). Client: `apps/client/src/modules/providerOrder/`.
> **Estado real**: módulo backend **sí existe y está montado**; CRUD + lifecycle + conversión a compra operativos. Última revisión: 2026-12-28.
>
> **Corrección de inventario**: `docs/modules/INDEX.md` y `docs/application-context.md` afirmaban "no hay módulo backend en absoluto (solo frontend) → 404". Verificado contra código el 2026-12-28: `modules/providerOrder/` existe (server + client) y está montado en `routes/v1/index.ts:66` (`router.use('/providerOrder', providerOrder)`). El cliente llama `/api/v1/providerOrder`, que coincide con el mount.

---

## 1. Metadatos

| Campo            | Valor                                                                                   |
| ---------------- | --------------------------------------------------------------------------------------- |
| **Módulo**       | `providerOrder`                                                                         |
| **Estado real**  | Operativo con hallazgos menores                                                         |
| **Path Server**  | `apps/server/src/modules/providerOrder/` (`.ts`)                                        |
| **Path Client**  | `apps/client/src/modules/providerOrder/` (`.jsx`, `.js`)                                |
| **Base URL API** | `/api/v1/providerOrder`                                                                 |
| **Mounted at**   | `apps/server/src/routes/v1/index.ts:66` → `router.use('/providerOrder', providerOrder)` |

---

## 2. Introducción y Objetivos

Gestión de **pedidos a proveedores** con líneas de detalle (`productId`, `quantity`, `estimatedPrice`), total calculado con Decimal, notas, fechas de entrega esperada/real y lifecycle forward-only (`PENDING → PROCESSING → SHIPPED → RECEIVED → COMPLETED`, `CANCELLED` desde no terminales). Incluye **conversión a compra** en transacción (`POST /providerOrder/:id/convert`) que crea la `purchase`, copia `estimatedPrice → price` y guarda `purchaseId`.

**Funcionalidades previstas:**

- Listado paginado con filtros `supplierId` y `status`.
- Alta con al menos una línea; total calculado en servidor.
- Edición parcial con reemplazo atómico de detalles y recálculo de total.
- Transiciones de estado validadas y estampado automático de `deliveredOn` a `RECEIVED`/`COMPLETED` (solo ADMIN lo fija manualmente).
- Borrado (409 si está ligado a una compra).
- Conversión a compra (404 si no existe, 409 si ya convertido, 400 si cancelado).

**Funcionalidades operativas hoy:** todas las anteriores.

---

## 3. Contexto y Alcance

```
[Admin/Manager] ──JWT+CSRF──▶ providerOrder ──▶ /api/v1/providerOrder
                                     ├── N:1 ──▶ productProviders (supplierId)
                                     ├── 1:N ──▶ providerOrderDetail ──▶ products
                                     ├── N:1 ──▶ users (createdBy/updatedBy)
                                     └── 1:1? ─▶ purchase (purchaseId al convertir)
```

**In-Scope**: CRUD de pedidos a proveedor, detalle, total Decimal, lifecycle, `deliveredOn`, conversión a compra, RBAC.
**Out-of-Scope**: facturación, recepción física/stock, notificaciones, envíos/logística, devoluciones.

---

## 4. Restricciones

| ID   | Restricción                                                                   |
| ---- | ----------------------------------------------------------------------------- |
| C-01 | PostgreSQL + Prisma ORM                                                       |
| C-02 | Express + React + RTK Query                                                   |
| C-03 | `verifyToken` en todo el router                                               |
| C-04 | Roles: ADMIN, MANAGER + permisos `canView/Create/Edit/DeleteProviderOrder`    |
| C-05 | `details` min 1; `estimatedPrice` ≥ 0 con ≤ 2 decimales (`money` de `orders`) |
| C-06 | Lifecycle forward-only (`orderLifecycle`), terminales COMPLETED/CANCELLED     |
| C-07 | `deliveredOn` manual solo ADMIN; auto-estampado a RECEIVED/COMPLETED          |
| C-08 | `purchaseId` nunca viene del cliente (solo la conversión lo escribe)          |
| C-09 | Paginación con `getSafePagination` (cap 100)                                  |

---

## 5. Stack Tecnológico

Express, Prisma (`$transaction`, `Decimal`), PostgreSQL, Joi, React, RTK Query, React Hook Form + Zod, react-i18next, shadcn/ui.

---

## 6. Arquitectura del Módulo

```
apps/server/src/modules/providerOrder/
├── types.ts                          # ProviderOrderListItem, filters, create/patch data, inputs
├── dao.ts                            # listado + count, create/patch, delete (409 si purchase), convert (tx)
├── service.ts                        # paginación, lifecycle, deliveredOn, delegación
├── controller.ts                     # 5 handlers
├── routes.ts                         # 5 rutas + RBAC + Joi + OpenAPI
├── schemas/providerOrder.joi.ts      # create, update, filters (orders/money + ORDER_STATUSES)
└── providerOrder-service.unit.test.ts

apps/client/src/modules/providerOrder/
├── api/providerOrderApi.js           # 5 endpoints RTK Query (tag 'ProviderOrders')
├── pages/ProviderOrders.jsx          # 346 LOC
├── components/ProviderOrdersDatatable.jsx, ProviderOrdersDialog.jsx (532 LOC), ProviderOrdersFiltersForm.jsx
└── utils/schema.js                   # Zod ClientOrder-like schema con estimatedPrice
```

---

## 7. Building Blocks — Server

### Router (routes.ts)

Middleware global: `router.use(verifyToken)`. Todos los endpoints exigen roles `ADMIN`/`MANAGER` + permiso correspondiente.

| Método | Ruta           | Middlewares                                                                                     | Handler                          |
| ------ | -------------- | ----------------------------------------------------------------------------------------------- | -------------------------------- |
| GET    | `/`            | RBAC `canViewProviderOrder` → `validateQueryParams(providerOrderFiltersSchema)`                 | `getAllProviderOrders`           |
| POST   | `/`            | RBAC `canCreateProviderOrder` → `validateSchema(providerOrderCreateSchema)`                     | `createProviderOrder`            |
| PATCH  | `/:id`         | RBAC `canEditProviderOrder` → `validatePathParam` → `validateSchema(providerOrderUpdateSchema)` | `patchProviderOrderById`         |
| DELETE | `/:id`         | RBAC `canDeleteProviderOrder` → `validatePathParam`                                             | `deleteProviderOrderById`        |
| POST   | `/:id/convert` | RBAC `canEditProviderOrder` → `validatePathParam`                                               | `convertProviderOrderToPurchase` |

### Controller (controller.ts)

- `getAllProviderOrders(req.safeQuery)` → `200 { dataList, total }`.
- `createProviderOrder(req.body + createdBy: req.userId + userRole: req.userRole)` → `201`.
- `patchProviderOrderById(id, req.body + updatedBy: req.userId + userRole)` → `200`.
- `deleteProviderOrderById(id)` → `200`.
- `convertProviderOrderToPurchase(id, req.userId)` → `200` pedido con `purchaseId` y compra incluida.

### Service (service.ts)

- `parseDate`: string ISO → `Date`.
- `assertCanSetDeliveredOn(deliveredOn, userRole)`: `deliveredOn` manual solo ADMIN (403).
- `getAllProviderOrders(filters)`: `getSafePagination`, DAO.
- `createProviderOrder(data)`: valida `deliveredOn`, parsea fechas, DAO.
- `patchProviderOrderById(id, data)`: busca actual (404); valida transición si viene `status`; valida `deliveredOn`; auto-estampa `deliveredOn` al alcanzar `RECEIVED`/`COMPLETED` si estaba vacío; DAO.
- `deleteProviderOrderById(id)`: DAO (409 si `purchaseId` ligado).
- `convertProviderOrderToPurchase(id, userId)`: DAO transaccional.

### DAO (dao.ts)

- `providerOrderInclude`: proveedor (`productOrders`), detalles (con producto), compra, usuarios creador/actualizador.
- `buildWhere(filters)`: `supplierId?`, `status?`.
- `getAllProviderOrders`: `findMany` + `count`, `orderBy createdOn desc`.
- `findProviderOrderById`: `findUnique` con include.
- `createProviderOrder`: `total = computeDetailsTotal(details.map(q, estimatedPrice))`; `create` con `productOrders.connect`, `userProviderOrderCreated.connect`, estado (default PENDING), `notes`, fechas, `total`, `createdOn`, `details.create` (Decimal `estimatedPrice`).
- `patchProviderOrderById`: update atómico; si vienen `details`, reemplaza y recalcula total.
- `deleteProviderOrderById`: `$transaction` — 409 si `purchaseId !== null`; borra detalles y orden.
- `convertProviderOrderToPurchase`: `$transaction` — 404/409/400; crea `purchase` (proveedor `supplierId`, `userPurchaseCreated`, `total` de la orden, `purchaseDetail.create` con `estimatedPrice` como `price`); actualiza orden con `purchaseId`, `updatedBy`, `updatedOn`; devuelve orden con include.

### Tipos (types.ts)

`ProviderOrderDetailInput`, `ProviderOrderListItem`, `ProviderOrderListFilters`, `ProviderOrdersQuery`, `ProviderOrdersPage`, `ProviderOrderCreateData`, `ProviderOrderPatchData`, `ProviderOrderInput`.

### Validación Joi (schemas/providerOrder.joi.ts)

```ts
providerOrderDetailSchema: productId (req), quantity (int ≥1 req), estimatedPrice (money req)
providerOrderCreateSchema: supplierId (req), status? (ORDER_STATUSES), notes? (≤500),
                           expectedDeliveryDate?/deliveredOn? (iso/null),
                           details (min 1 req) — purchaseId ausente (rechazado por whitelist)
providerOrderUpdateSchema:  parcial
providerOrderFiltersSchema: supplierId? (int allow ''), status? (allow ''), limit (1..100), page (1..1000)
```

---

## 8. Building Blocks — Client

### RTK Query (api/providerOrderApi.js)

Tag `ProviderOrders`. Endpoints: `getAllProviderOrders` (`GET /providerOrder` params), `createProviderOrder` (`POST /providerOrder/`), `updateProviderOrderById` (`PATCH /providerOrder/:id`), `deleteProviderOrderById` (`DELETE /providerOrder/:id`), `convertProviderOrderToPurchase` (`POST /providerOrder/:id/convert`).

### Página (pages/ProviderOrders.jsx, 346 LOC)

Listado paginado, filtros, diálogo y acción de conversión a compra con alertas de éxito/error.

### Componentes

- **ProviderOrdersDatatable.jsx** (84 LOC): tabla de pedidos (proveedor, estado, total, fechas, acción convertir).
- **ProviderOrdersDialog.jsx** (532 LOC): formulario con proveedor, estado, notas, fechas y líneas (`estimatedPrice`).
- **ProviderOrdersFiltersForm.jsx** (124 LOC): filtros `supplierId` y `status`.

### Utils (utils/schema.js)

`ORDER_STATUSES`, `hasAtMostTwoDecimals`, schema con coerción numérica: `supplierId` int > 0, `estimatedPrice` ≥ 0 y ≤ 2 decimales, `details` min 1, `.strict()` (mismo patrón que `clientOrder`).

---

## 9. Modelo de Datos

### `providerOrder` (schema.prisma:915-938)

| Columna                | Tipo        | Constraints / default    |
| ---------------------- | ----------- | ------------------------ |
| `id`                   | Int         | PK autoincrement         |
| `supplierId`           | Int         | FK → productProviders.id |
| `createdBy`            | Int         | FK → users.id            |
| `updatedBy`            | Int?        | FK → users.id            |
| `status`               | orderStatus | default `PENDING`        |
| `notes`                | String?     |                          |
| `createdOn`            | DateTime    | Timestamp(3)             |
| `updatedOn`            | DateTime?   | Timestamp(3)             |
| `purchaseId`           | Int?        | FK → purchase.id (1:1)   |
| `total`                | Decimal     | default 0, Decimal(18,2) |
| `expectedDeliveryDate` | DateTime?   | Timestamp(3)             |
| `deliveredOn`          | DateTime?   | Timestamp(3)             |

### `providerOrderDetail` (schema.prisma:939-948)

`id`, `orderId` FK → providerOrder, `productId` FK → products, `quantity` Int, `estimatedPrice` Decimal(18,2).

### `enum orderStatus` (schema.prisma:875-882)

`PENDING`, `PROCESSING`, `SHIPPED`, `RECEIVED`, `COMPLETED`, `CANCELLED`.

### Relaciones

`providerOrder` N:1 `productProviders` (`providerOrder`), N:1 `users` (`userProviderOrderCreated`/`Updated`), 1:N `providerOrderDetail`, N:1 opcional `purchase` (`purchaseId`). Sin soft-delete ni índice propio.

---

## 10. Contratos de API

Base `/api/v1` · Auth Bearer · CSRF en mutaciones. Roles permitidos: ADMIN, MANAGER.

### `GET /providerOrder`

Query (whitelist): `supplierId?`, `status?` (enum o `''`), `page?` 1..1000, `limit?` 1..100 (default 20).
`200` → `{ dataList: [pedido + proveedor + details + purchase + user*], total }` · `400` · `401` · `403`.

### `POST /providerOrder`

Body: `{ supplierId, status?, notes?, expectedDeliveryDate?, deliveredOn?, details: [{ productId, quantity≥1, estimatedPrice (≥0, ≤2 dec) }] (min 1) }`.
`201` → pedido creado · `400` · `401` · `403` (incluye `deliveredOn` manual por no-ADMIN).

### `PATCH /providerOrder/:id`

Path numérico. Body parcial; `details` reemplaza líneas y recalcula `total`.
`200` → actualizado · `400` transición inválida · `401` · `403` · `404`.

### `DELETE /providerOrder/:id`

`200` → eliminado · `401` · `403` · `404` · `409` si está ligado a una compra.

### `POST /providerOrder/:id/convert`

Sin body. `200` → pedido con `purchaseId` y compra creada · `400` si `CANCELLED` · `401` · `403` · `404` · `409` si ya convertido.

---

## 11. Validación

### Joi (Server) — `schemas/providerOrder.joi.ts`

Reutiliza `ORDER_STATUSES` y `money` de `modules/orders`. `allowUnknown:false`: `purchaseId`, `total`, `createdBy`, `updatedBy` del cliente son rechazados con `400`.

### Zod (Client) — `utils/schema.js`

Igual patrón que `clientOrder`: coerción a número; `estimatedPrice` ≥ 0 con 2 decimales; `.strict()`.

**Mismatch conocido:** reglas duplicadas en cliente respecto a `modules/orders/orderLifecycle` y `money.joi` (riesgo de drift si cambian en servidor).

---

## 12. Seguridad

**Limpio (verificado):**

- Auth: `router.use(verifyToken)`.
- Authz: RBAC por endpoint (`canView/Create/Edit/DeleteProviderOrder`), solo ADMIN/MANAGER; fail-closed.
- `purchaseId` no se acepta del cliente (whitelist Joi) — solo la conversión lo escribe.
- `total` calculado en servidor con `Prisma.Decimal`.
- `deliveredOn` manual restringido a ADMIN (403).
- Lifecycle validado con `assertValidStatusTransition`.
- Conversión y borrado en `$transaction`.
- Path param validado (`validatePathParam`).
- Sin SQL crudo (Prisma).

**Hallazgos:**

- **[LOW] A01** — `verifyRole.ts`: bypass ADMIN por `isAdmin`/`roleId===1`/`jwtId===1`.
- **[MEDIUM] A04** — rate limiter general no registrado.
- **[LOW] A01** — `deleteProviderOrderById` borra físicamente sin auditoría (solo bloquea si hay compra ligada).
- **[LOW] A04** — la conversión no crea movimientos de inventario ni incrementa stock al crear la compra (coherente con `purchase`).

---

## 13. Bugs y Deuda Técnica (estado real)

### CRITICAL / HIGH

Ninguno identificado.

### MEDIUM

- **M-1** `[correctness]` — `providerOrderUpdateSchema` no tiene `.min(1)`: un PATCH `{}` pasa validación y ejecuta un update vacío.
- **M-2** `[design]` — Reglas de lifecycle y money duplicadas en cliente; `ORDER_STATUSES` y precisión de 2 decimales deben mantenerse sincronizadas manualmente.
- **M-3** `[correctness]` — `deleteProviderOrderById`/`convertProviderOrderToPurchase` dependen de FKs para `supplierId`/`productId`; errores Prisma no mapeados.
- **M-4** `[domain:invariant]` — `patchProviderOrderById` permite editar pedidos en estado terminal y reemplazar detalles sin validar efecto posterior.
- **M-5** `[domain:audit]` — Sin historial de transiciones ni log de borrado/conversión.

### LOW / NIT

- **LOW** — `getAllProviderOrders` no valida `take <= 0` (getSafePagination siempre ≥1).
- **LOW** — `providerOrderFiltersSchema` solo `supplierId`/`status`; sin rango de fechas ni rango de total.
- **LOW** — `providerOrderApi.js`: comentarios "tag 'Notes'".
- **LOW** — `providerOrder/routes.ts`: JSDoc swagger con respuestas copiadas en algunas operaciones.
- **NIT** — `types.ts`: `ProviderOrderInput` mezcla campos de controller con contrato API.
- **NIT** — `ProviderOrdersDialog.jsx` 532 LOC sin test propio de lógica de formulario (solo unit del schema/página).

### Reglas de negocio (invariantes)

| #   | Regla                                                     | Cumple?                                  |
| --- | --------------------------------------------------------- | ---------------------------------------- |
| R1  | `total = sum(quantity × estimatedPrice)` exacto           | ✅ `computeDetailsTotal` en create/patch |
| R2  | `details` min 1                                           | ✅ Joi + Zod                             |
| R3  | Dinero ≥ 0 y ≤ 2 decimales                                | ✅ `money` + Zod                         |
| R4  | Lifecycle forward-only; terminales COMPLETED/CANCELLED    | ✅ `assertValidStatusTransition`         |
| R5  | RECEIVED/COMPLETED estampan `deliveredOn` si estaba vacío | ✅ service                               |
| R6  | `deliveredOn` manual solo ADMIN                           | ✅ `assertCanSetDeliveredOn`             |
| R7  | `purchaseId` solo lo escribe la conversión                | ✅ whitelist Joi                         |
| R8  | Conversión crea compra y enlaza `purchaseId` atómicamente | ✅ DAO `$transaction`                    |
| R9  | No convertir pedido cancelado / dos veces                 | ✅ 400 / 409                             |
| R10 | No borrar pedido ligado a compra                          | ✅ 409                                   |
| R11 | `createdBy`/`updatedBy` del token                         | ✅ controller                            |
| R12 | Borrado con trazabilidad                                  | ❌ hard delete (M-5)                     |

---

## 14. Cobertura y Tests

- **Server**: `apps/server/src/modules/providerOrder/providerOrder-service.unit.test.ts`; `tests/integration/orders/orders-endpoints.integration.test.ts`, `orders-validation.integration.test.ts`.
- **Client**: `ProviderOrdersDatatable.ui.test.jsx` (+ snapshot), `ProviderOrdersDialog.unit.test.jsx`.
- **E2E**: sin spec propia.

---

## 15. Seguridad y Permisos (detalle)

Permisos seedeados: `canViewProviderOrder`, `canCreateProviderOrder`, `canEditProviderOrder`, `canDeleteProviderOrder` (la conversión usa `canEditProviderOrder`). Roles admitidos: `ADMIN`, `MANAGER` (USER no). `verifyRole`: ADMIN bypass; no-admin requiere rol + permiso (fail-closed). `deliveredOn` manual exige además rol ADMIN. Sin gating de permisos en frontend.

---

## 16. Glosario

| Término                | Definición                                                  |
| ---------------------- | ----------------------------------------------------------- |
| **Pedido a proveedor** | Orden de compra a un proveedor (`providerOrder`)            |
| **Conversión**         | Crear una `purchase` desde el pedido y guardar `purchaseId` |
| **deliveredOn**        | Fecha de entrega real; auto o ADMIN                         |
| **orderStatus**        | PENDING/PROCESSING/SHIPPED/RECEIVED/COMPLETED/CANCELLED     |
| **estimatedPrice**     | Precio estimado de la línea (Decimal 18,2)                  |
| **Forward-only**       | Solo avanza en la secuencia; cancelable hasta terminal      |

---

## 17. Apéndices

### Archivos (LOC)

```
SERVER: types.ts, dao.ts, service.ts, controller.ts, routes.ts,
        schemas/providerOrder.joi.ts, providerOrder-service.unit.test.ts
CLIENT: api/providerOrderApi.js (75), pages/ProviderOrders.jsx (346),
        ProviderOrdersDatatable.jsx (84), ProviderOrdersDialog.jsx (532),
        ProviderOrdersFiltersForm.jsx (124), utils/schema.js (76)
```

### Middleware Stack (global, app.ts)

`helmet` → `permissions-policy` → `express.urlencoded` → `express.json` → `cookieParser` → `cors` → `telemetry` → `csrfConditional` en `/api/v1` → rutas → 404 → `sentry` → `errorHandler`. Router de providerOrder: `verifyToken` global + RBAC/Joi por ruta.

### Referencias

- `docs/application-context.md` §4 (claim corregido: backend existe), §8
- `apps/server/prisma/schema.prisma:875-948`
- `apps/server/src/modules/orders/orderLifecycle.ts`, `apps/server/src/modules/orders/money.joi.ts`
- `apps/server/src/modules/purchase/`
