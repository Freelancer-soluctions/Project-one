# Módulo: ClientOrder (Pedidos de cliente) — Server + Client

> Documentación técnica **actualizada** del módulo **ClientOrder**.
> arc42 / C4 / IEEE 1016 · End-to-end (frontend → backend).
> Backend: `apps/server/src/modules/clientOrder/` (TypeScript). Client: `apps/client/src/modules/clientOrder/`.
> **Estado real**: módulo backend **sí existe y está montado**; CRUD + lifecycle + conversión a venta operativos. Última revisión: 2026-12-28.
>
> **Corrección de inventario**: `docs/modules/INDEX.md` y `docs/application-context.md` afirmaban "no hay módulo backend / solo frontend → 404". Verificado contra código el 2026-12-28: `modules/clientOrder/` existe (server + client) y está montado en `routes/v1/index.ts:65` (`router.use('/clientOrder', clientOrder)`).

---

## 1. Metadatos

| Campo            | Valor                                                                               |
| ---------------- | ----------------------------------------------------------------------------------- |
| **Módulo**       | `clientOrder`                                                                       |
| **Estado real**  | Operativo con hallazgos menores                                                     |
| **Path Server**  | `apps/server/src/modules/clientOrder/` (`.ts`)                                      |
| **Path Client**  | `apps/client/src/modules/clientOrder/` (`.jsx`, `.js`)                              |
| **Base URL API** | `/api/v1/clientOrder`                                                               |
| **Mounted at**   | `apps/server/src/routes/v1/index.ts:65` → `router.use('/clientOrder', clientOrder)` |

---

## 2. Introducción y Objetivos

Gestión de **pedidos de clientes** con líneas de detalle (`productId`, `quantity`, `unitPrice`), total calculado con Decimal, notas, fechas de entrega esperada/real y ciclo de vida forward-only (`PENDING → PROCESSING → SHIPPED → RECEIVED → COMPLETED`, `CANCELLED` desde no terminales). Incluye **conversión a venta** en transacción (`POST /clientOrder/:id/convert`) que crea la `sale` y persiste `saleId`.

**Funcionalidades previstas:**

- Listado paginado con filtros `clientId` y `status`.
- Alta con al menos una línea; total calculado en servidor.
- Edición parcial con reemplazo atómico de detalles y recálculo de total.
- Transiciones de estado validadas y estampado automático de `deliveredOn` al llegar a `RECEIVED`/`COMPLETED` (solo ADMIN puede fijarlo manualmente).
- Borrado (409 si ya está convertido a venta).
- Conversión a venta (404 si no existe, 409 si ya convertida, 400 si cancelada).

**Funcionalidades operativas hoy:** todas las anteriores.

---

## 3. Contexto y Alcance

```
[Admin/Manager] ──JWT+CSRF──▶ clientOrder ──▶ /api/v1/clientOrder
                                    ├── N:1 ──▶ clients (clientId)
                                    ├── 1:N ──▶ clientOrderDetail ──▶ products
                                    ├── N:1 ──▶ users (createdBy/updatedBy)
                                    └── 1:1? ─▶ sale (saleId al convertir)
```

**In-Scope**: CRUD de pedidos, detalle, total Decimal, lifecycle, `deliveredOn`, conversión a venta, RBAC.
**Out-of-Scope**: facturación, reserva/descuento de stock, notificaciones, envíos/logística, devoluciones.

---

## 4. Restricciones

| ID   | Restricción                                                               |
| ---- | ------------------------------------------------------------------------- |
| C-01 | PostgreSQL + Prisma ORM                                                   |
| C-02 | Express + React + RTK Query                                               |
| C-03 | `verifyToken` en todo el router                                           |
| C-04 | Roles: ADMIN, MANAGER + permisos `canView/Create/Edit/DeleteClientOrder`  |
| C-05 | `details` min 1; `unitPrice` ≥ 0 con ≤ 2 decimales (`money` de `orders`)  |
| C-06 | Lifecycle forward-only (`orderLifecycle`), terminales COMPLETED/CANCELLED |
| C-07 | `deliveredOn` manual solo ADMIN; auto-estampado a RECEIVED/COMPLETED      |
| C-08 | `saleId` nunca viene del cliente (solo la conversión lo escribe)          |
| C-09 | Paginación con `getSafePagination` (cap 100)                              |

---

## 5. Stack Tecnológico

Express, Prisma (`$transaction`, `Decimal`), PostgreSQL, Joi, React, RTK Query, React Hook Form + Zod, react-i18next, shadcn/ui.

---

## 6. Arquitectura del Módulo

```
apps/server/src/modules/clientOrder/
├── types.ts                          # ClientOrderListItem, filters, create/patch data, inputs
├── dao.ts                            # listado + count, create/patch, delete (409 si sale), convert (tx)
├── service.ts                        # paginación, lifecycle, deliveredOn, delegación
├── controller.ts                     # 5 handlers
├── routes.ts                         # 5 rutas + RBAC + Joi + OpenAPI
├── schemas/clientOrder.joi.ts        # create, update, filters (usa orders/money + ORDER_STATUSES)
└── clientOrder-service.unit.test.ts

apps/client/src/modules/clientOrder/
├── api/clientOrderApi.js             # 5 endpoints RTK Query (tag 'ClientOrder')
├── pages/ClientOrder.jsx             # 367 LOC
├── components/ClientOrderDatatable.jsx, ClientOrderDialog.jsx (417 LOC), ClientOrderFiltersForm.jsx
└── utils/schema.js                   # Zod ClientOrderSchema, ClientOrderDetailSchema, ORDER_STATUSES
```

---

## 7. Building Blocks — Server

### Router (routes.ts)

Middleware global: `router.use(verifyToken)`. Todos los endpoints exigen roles `ADMIN`/`MANAGER` + permiso correspondiente.

| Método | Ruta           | Middlewares                                                                                 | Handler                    |
| ------ | -------------- | ------------------------------------------------------------------------------------------- | -------------------------- |
| GET    | `/`            | RBAC `canViewClientOrder` → `validateQueryParams(clientOrderFiltersSchema)`                 | `getAllClientOrders`       |
| POST   | `/`            | RBAC `canCreateClientOrder` → `validateSchema(clientOrderCreateSchema)`                     | `createClientOrder`        |
| PATCH  | `/:id`         | RBAC `canEditClientOrder` → `validatePathParam` → `validateSchema(clientOrderUpdateSchema)` | `patchClientOrderById`     |
| DELETE | `/:id`         | RBAC `canDeleteClientOrder` → `validatePathParam`                                           | `deleteClientOrderById`    |
| POST   | `/:id/convert` | RBAC `canEditClientOrder` → `validatePathParam`                                             | `convertClientOrderToSale` |

### Controller (controller.ts)

- `getAllClientOrders(req.safeQuery)` → `200 { dataList, total }`.
- `createClientOrder(req.body + createdBy: req.userId + userRole: req.userRole)` → `201`.
- `patchClientOrderById(id, req.body + updatedBy: req.userId + userRole)` → `200`.
- `deleteClientOrderById(id)` → `200` (mensaje).
- `convertClientOrderToSale(id, req.userId)` → `200` orden con `saleId` y venta incluida.

### Service (service.ts)

- `parseDate(value)`: convierte strings ISO a `Date` (Joi valida pero no reescribe).
- `assertCanSetDeliveredOn(deliveredOn, userRole)`: si viene `deliveredOn` y el rol no es `ADMIN` → `403`.
- `getAllClientOrders(filters)`: `getSafePagination`, DAO.
- `createClientOrder(data)`: valida `deliveredOn` (ADMIN), parsea fechas, DAO.
- `patchClientOrderById(id, data)`: busca actual (404); si viene `status`, valida transición (`assertValidStatusTransition`); valida `deliveredOn` ADMIN; calcula auto-estampado: si no se envió `deliveredOn`, el estado objetivo es `RECEIVED`/`COMPLETED` y `current.deliveredOn === null` → `new Date()`; DAO.
- `deleteClientOrderById(id)`: DAO (lanza 409 si `saleId` ligado).
- `convertClientOrderToSale(id, userId)`: DAO transaccional.

### DAO (dao.ts)

- `clientOrderInclude`: cliente, detalles (con producto), venta, usuarios creador/actualizador (solo nombre).
- `buildWhere(filters)`: `clientId?`, `status?`.
- `getAllClientOrders(filters, take, skip)`: `findMany` + `count`, `orderBy createdOn desc`.
- `findClientOrderById(id)`: `findUnique` con include.
- `createClientOrder(data)`: calcula `total = computeDetailsTotal(details.map(q, unitPrice))`; `create` con `clients.connect`, `userClientOrderCreated.connect`, estado (default PENDING), `notes`, fechas, `total`, `createdOn`, `details.create` (Decimal).
- `patchClientOrderById(id, data)`: actualización atómica; si vienen `details`, reemplaza líneas y recalcula `total` en la misma operación; `userClientOrderUpdated.connect`.
- `deleteClientOrderById(id)`: `$transaction` — si `saleId !== null` lanza `ClientError 409` (RN-ORD-007); borra detalles y orden.
- `convertClientOrderToSale(id, userId)`: `$transaction` — 404 si no existe, 409 si ya convertida, 400 si `CANCELLED`; crea `sale` (cliente, `userSaleCreated`, `total` de la orden, `saleDetail.create` con `unitPrice` como `price`); actualiza orden con `saleId`, `updatedBy`, `updatedOn`; devuelve orden con include.

### Tipos (types.ts)

`ClientOrderDetailInput`, `ClientOrderListItem` (Prisma payload con include), `ClientOrderListFilters`, `ClientOrdersQuery`, `ClientOrdersPage`, `ClientOrderCreateData`, `ClientOrderPatchData`, `ClientOrderInput`.

### Validación Joi (schemas/clientOrder.joi.ts)

```ts
clientOrderDetailSchema: productId (req), quantity (int ≥1 req), unitPrice (money req)
clientOrderCreateSchema: clientId (req), status? (ORDER_STATUSES), notes? (≤500),
                         expectedDeliveryDate?/deliveredOn? (iso/null),
                         details (min 1 req) — saleId ausente (rechazado por whitelist)
clientOrderUpdateSchema:  parcial (clientId?, status?, notes?, fechas?, details? min 1)
clientOrderFiltersSchema: clientId? (int allow ''), status? (allow ''), limit (1..100), page (1..1000)
```

---

## 8. Building Blocks — Client

### RTK Query (api/clientOrderApi.js)

Tag `ClientOrder`. Endpoints: `getAllClientOrders` (`GET /clientOrder` params), `createClientOrder` (`POST /clientOrder/`), `updateClientOrderById` (`PATCH /clientOrder/:id`), `deleteClientOrderById` (`DELETE /clientOrder/:id`), `convertClientOrderToSale` (`POST /clientOrder/:id/convert`).

### Página (pages/ClientOrder.jsx, 367 LOC)

Listado paginado, filtros, diálogo y acción de conversión (`makeConvertHandler` → `convertClientOrderToSale(id)` con alerta de éxito/error). Usa `useLazyGetAllClientOrderQuery`, `useCreateClientOrderMutation`, `useUpdateClientOrderByIdMutation`, `useDeleteClientOrderByIdMutation`.

### Componentes

- **ClientOrderDatatable.jsx** (93 LOC): tabla de pedidos (cliente, estado, total, fechas, acciones convertir/editar/eliminar).
- **ClientOrderDialog.jsx** (417 LOC): formulario con cliente, estado, notas, fechas de entrega y líneas de detalle.
- **ClientOrderFiltersForm.jsx** (145 LOC): filtros `clientId` y `status`.

### Utils (utils/schema.js)

`ORDER_STATUSES` (6 estados), `hasAtMostTwoDecimals`, `ClientOrderDetailSchema` (`productId` int > 0, `quantity` int ≥ 1, `unitPrice` ≥ 0 con ≤ 2 decimales), `ClientOrderSchema` (`clientId` int > 0, `status?`, `notes? ≤500`, `expectedDeliveryDate?` string, `details` min 1, `.strict()`).

---

## 9. Modelo de Datos

### `clientOrder` (schema.prisma:884-903)

| Columna                | Tipo        | Constraints / default       |
| ---------------------- | ----------- | --------------------------- |
| `id`                   | Int         | PK autoincrement            |
| `clientId`             | Int         | FK → clients.id             |
| `createdBy`            | Int         | FK → users.id               |
| `updatedBy`            | Int?        | FK → users.id               |
| `status`               | orderStatus | default `PENDING`           |
| `notes`                | String?     |                             |
| `createdOn`            | DateTime    | Timestamp(3)                |
| `updatedOn`            | DateTime?   | Timestamp(3)                |
| `saleId`               | Int?        | FK → sale.id (relación 1:1) |
| `total`                | Decimal     | default 0, Decimal(18,2)    |
| `expectedDeliveryDate` | DateTime?   | Timestamp(3)                |
| `deliveredOn`          | DateTime?   | Timestamp(3)                |

### `clientOrderDetail` (schema.prisma:904-913)

`id`, `orderId` FK → clientOrder, `productId` FK → products, `quantity` Int, `unitPrice` Decimal(18,2).

### `enum orderStatus` (schema.prisma:875-882)

`PENDING`, `PROCESSING`, `SHIPPED`, `RECEIVED`, `COMPLETED`, `CANCELLED`.

### Relaciones

`clientOrder` N:1 `clients` (`orderClient`), N:1 `users` (`userClientOrderCreated`/`Updated`), 1:N `clientOrderDetail`, N:1 opcional `sale` (`saleId`); `sale` tiene inversa `clientOrder[]`. Sin soft-delete ni índice explícito propio.

---

## 10. Contratos de API

Base `/api/v1` · Auth Bearer · CSRF en mutaciones. Roles permitidos: ADMIN, MANAGER.

### `GET /clientOrder`

Query (whitelist): `clientId?`, `status?` (enum o `''`), `page?` 1..1000, `limit?` 1..100 (default 20).
`200` → `{ dataList: [orden + cliente + details + sale + user* ], total }` · `400` · `401` · `403`.

### `POST /clientOrder`

Body: `{ clientId, status?, notes?, expectedDeliveryDate?, deliveredOn?, details: [{ productId, quantity≥1, unitPrice (≥0, ≤2 dec) }] (min 1) }`. `createdBy` del token; `total` calculado.
`201` → orden creada · `400` · `401` · `403` (incluye `deliveredOn` manual por no-ADMIN).

### `PATCH /clientOrder/:id`

Path numérico. Body parcial; `details` reemplaza las líneas y recalcula `total` atómicamente.
`200` → orden actualizada · `400` transición inválida · `401` · `403` · `404`.

### `DELETE /clientOrder/:id`

`200` → eliminada · `401` · `403` · `404` · `409` si está ligada a una venta (`saleId`).

### `POST /clientOrder/:id/convert`

Sin body. `200` → orden con `saleId` y venta creada · `400` si `CANCELLED` · `401` · `403` · `404` · `409` si ya convertida.

---

## 11. Validación

### Joi (Server) — `schemas/clientOrder.joi.ts`

Reutiliza `ORDER_STATUSES` y `money` de `modules/orders`. `allowUnknown:false` (whitelist): `saleId`, `total`, `createdBy`, `updatedBy` del cliente son rechazados con `400`.

### Zod (Client) — `utils/schema.js`

`ClientOrderSchema` con coerción a número; `.strict()` (no permite campos extra en el form); `unitPrice` con precisión de 2 decimales y ≥ 0.

**Mismatch conocido:** `unitPrice`/`total` llegan como `Decimal` (string) desde la API y como string desde inputs; el schema coerciona números. `expectedDeliveryDate` se valida como string (no `Date`).

---

## 12. Seguridad

**Limpio (verificado):**

- Auth: `router.use(verifyToken)`.
- Authz: RBAC por endpoint (`canView/Create/Edit/DeleteClientOrder`), solo ADMIN/MANAGER; fail-closed.
- `saleId` no se acepta del cliente (Joi whitelist) — solo lo escribe la conversión.
- `total` calculado en servidor con `Prisma.Decimal` (`computeDetailsTotal`), nunca del cliente.
- `deliveredOn` manual restringido a ADMIN (403).
- Lifecycle validado por `assertValidStatusTransition`.
- Conversión y borrado en `$transaction`.
- Path param validado (`validatePathParam`).
- Sin SQL crudo (Prisma).

**Hallazgos:**

- **[LOW] A01** — `verifyRole.ts`: bypass ADMIN por `isAdmin`/`roleId===1`/`jwtId===1`.
- **[MEDIUM] A04** — rate limiter general no registrado.
- **[LOW] A01** — `deleteClientOrderById` borra físicamente sin auditoría (solo bloquea si hay venta ligada).
- **[LOW] A04** — la conversión no verifica stock ni descuenta inventario al crear la venta (coherente con `sales`, que tampoco lo hace).

---

## 13. Bugs y Deuda Técnica (estado real)

### CRITICAL / HIGH

Ninguno identificado.

### MEDIUM

- **M-1** `[correctness]` — `clientOrderUpdateSchema` no tiene `.min(1)`: un PATCH `{}` pasa validación y ejecuta un update vacío (toca `updatedOn`).
- **M-2** `[design]` — Reglas de lifecycle y money duplicadas en el cliente (`ORDER_STATUSES`, precisión 2 decimales) respecto a `modules/orders`; riesgo de drift.
- **M-3** `[domain:invariant]` — `deleteClientOrderById` y `convertClientOrderToSale` no validan que el cliente/producto sigan existiendo (dependen de FK); errores Prisma no mapeados.
- **M-4** `[correctness]` — `patchClientOrderById`: si el cliente envía `status: CANCELLED` y luego intenta convertir, la conversión devuelve 400 (correcto); pero enviar `deliveredOn: null` explícito para limpiar la fecha por ADMIN está admitido sin validación de transición.
- **M-5** `[domain:audit]` — Sin historial de transiciones ni log de borrado/conversión.

### LOW / NIT

- **LOW** — `getAllClientOrders` no valida `take <= 0` (getSafePagination siempre ≥1).
- **LOW** — `clientOrder/service.ts`: `parseDate` acepta strings no ISO si Joi los dejó pasar (Joi date iso ya valida).
- **LOW** — `clientOrderFiltersSchema` no tiene `phone`/`fecha`; solo `clientId` y `status`.
- **NIT** — `clientOrderApi.js`: comentarios "tag 'Notes'".
- **NIT** — `clientOrder/routes.ts`: JSDoc swagger con respuestas copiadas ("message deleted") en operaciones de lectura.
- **NIT** — `types.ts`: `ClientOrderInput` mezcla campos de controller (`createdBy`, `userRole`) con API.

### Reglas de negocio (invariantes)

| #   | Regla                                                     | Cumple?                                  |
| --- | --------------------------------------------------------- | ---------------------------------------- |
| R1  | `total = sum(quantity × unitPrice)` exacto                | ✅ `computeDetailsTotal` en create/patch |
| R2  | `details` min 1                                           | ✅ Joi + Zod                             |
| R3  | Dinero ≥ 0 y ≤ 2 decimales                                | ✅ `money` Joi + Zod                     |
| R4  | Lifecycle forward-only; terminales COMPLETED/CANCELLED    | ✅ `assertValidStatusTransition`         |
| R5  | RECEIVED/COMPLETED estampan `deliveredOn` si estaba vacío | ✅ service                               |
| R6  | `deliveredOn` manual solo ADMIN                           | ✅ `assertCanSetDeliveredOn`             |
| R7  | `saleId` solo lo escribe la conversión                    | ✅ whitelist Joi                         |
| R8  | Conversión crea venta y enlaza `saleId` atómicamente      | ✅ DAO `$transaction`                    |
| R9  | No convertir orden cancelada                              | ✅ 400                                   |
| R10 | No convertir dos veces                                    | ✅ 409                                   |
| R11 | No borrar orden ligada a venta                            | ✅ 409                                   |
| R12 | `createdBy`/`updatedBy` del token                         | ✅ controller                            |
| R13 | Borrado con trazabilidad                                  | ❌ hard delete (M-5)                     |

---

## 14. Cobertura y Tests

- **Server**: `apps/server/src/modules/clientOrder/clientOrder-service.unit.test.ts`; `tests/integration/orders/orders-endpoints.integration.test.ts` y `orders-validation.integration.test.ts`; `tests/integration/security-functional/authorization-matrix.integration.test.ts`.
- **Client**: `ClientOrderDatatable.ui.test.jsx` (+ snapshot), `ClientOrderDialog.unit.test.jsx`, `utils/clientOrder-schema.unit.test.js`.
- **E2E**: sin spec propia.

---

## 15. Seguridad y Permisos (detalle)

Permisos seedeados: `canViewClientOrder`, `canCreateClientOrder`, `canEditClientOrder`, `canDeleteClientOrder` (la conversión usa `canEditClientOrder`). Roles admitidos: `ADMIN`, `MANAGER` (USER no). `verifyRole`: ADMIN bypass; no-admin requiere rol + permiso (fail-closed). `deliveredOn` manual exige además rol ADMIN (`req.userRole`). Sin gating de permisos en frontend.

---

## 16. Glosario

| Término               | Definición                                                    |
| --------------------- | ------------------------------------------------------------- |
| **Pedido de cliente** | Orden de compra de un cliente (`clientOrder`)                 |
| **Conversión**        | Crear una `sale` desde el pedido y guardar `saleId`           |
| **deliveredOn**       | Fecha de entrega real; auto o ADMIN                           |
| **orderStatus**       | PENDING/PROCESSING/SHIPPED/RECEIVED/COMPLETED/CANCELLED       |
| **Forward-only**      | Solo avanza en la secuencia; se puede cancelar hasta terminal |
| **unitPrice**         | Precio unitario de la línea (Decimal 18,2)                    |

---

## 17. Apéndices

### Archivos (LOC)

```
SERVER: types.ts, dao.ts, service.ts, controller.ts, routes.ts,
        schemas/clientOrder.joi.ts, clientOrder-service.unit.test.ts
CLIENT: api/clientOrderApi.js (75), pages/ClientOrder.jsx (367),
        ClientOrderDatatable.jsx (93), ClientOrderDialog.jsx (417),
        ClientOrderFiltersForm.jsx (145), utils/schema.js (76)
```

### Middleware Stack (global, app.ts)

`helmet` → `permissions-policy` → `express.urlencoded` → `express.json` → `cookieParser` → `cors` → `telemetry` → `csrfConditional` en `/api/v1` → rutas → 404 → `sentry` → `errorHandler`. Router de clientOrder: `verifyToken` global + RBAC/Joi por ruta.

### Referencias

- `docs/application-context.md` §4 (claim corregido: backend existe), §8
- `apps/server/prisma/schema.prisma:875-913`
- `apps/server/src/modules/orders/orderLifecycle.ts`, `apps/server/src/modules/orders/money.joi.ts`
- `apps/server/src/modules/sales/`
