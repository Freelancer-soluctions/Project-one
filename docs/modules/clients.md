# Módulo: Clients (Clientes) — Server + Client

> Documentación técnica **actualizada** del módulo **Clients**.
> arc42 / C4 / IEEE 1016 · End-to-end (frontend → backend).
> Backend: `apps/server/src/modules/clients/` (TypeScript). Client: `apps/client/src/modules/clients/`.
> **Estado real**: CRUD y catálogo operativos; filtro ILIKE sin comodines y sin unicidad de email (ver §13). Última revisión: 2026-12-28.

---

## 1. Metadatos

| Campo            | Valor                                                                       |
| ---------------- | --------------------------------------------------------------------------- |
| **Módulo**       | `clients`                                                                   |
| **Estado real**  | Operativo con hallazgos de búsqueda y unicidad                              |
| **Path Server**  | `apps/server/src/modules/clients/` (`.ts`)                                  |
| **Path Client**  | `apps/client/src/modules/clients/` (`.jsx`, `.js`)                          |
| **Base URL API** | `/api/v1/clients`                                                           |
| **Mounted at**   | `apps/server/src/routes/v1/index.ts:45` → `router.use('/clients', clients)` |

---

## 2. Introducción y Objetivos

Catálogo de **clientes** con nombre, email, teléfono y dirección. Se usa en ventas y pedidos de cliente.

**Funcionalidades previstas:**

- Listado paginado con filtros `name` y `email` (case-insensitive).
- Catálogo completo para selects (`GET /clients/clientsFilters`).
- Alta, edición parcial y borrado.
- Auditoría de creación/edición (`createdBy/createdOn`, `updatedBy/updatedOn`).

**Funcionalidades operativas hoy:** todas, con búsqueda parcial inconsistente (filas vs total).

---

## 3. Contexto y Alcance

```
[Admin/Manager/User] ──JWT+CSRF──▶ clients ──▶ /api/v1/clients
                                      ├── N:1 ──▶ users (createdBy/updatedBy)
                                      ├── 1:N ──▶ sale (clientId)
                                      └── 1:N ──▶ clientOrder (clientId)
```

**In-Scope**: CRUD de clientes, filtros, catálogo de filtros, auditoría de autor, RBAC.
**Out-of-Scope**: contactos múltiples, CRM, historial de compras, facturación.

---

## 4. Restricciones

| ID   | Restricción                                                                      |
| ---- | -------------------------------------------------------------------------------- |
| C-01 | PostgreSQL + Prisma ORM (listado con `$queryRaw`)                                |
| C-02 | Express + React + RTK Query                                                      |
| C-03 | `verifyToken` en todo el router                                                  |
| C-04 | Roles: ADMIN, MANAGER, USER en GET; **ADMIN/MANAGER** en mutaciones              |
| C-05 | Permisos `canViewClient`, `canCreateClient`, `canEditClient`, `canDeleteClient`  |
| C-06 | `name` ≤100, `email` ≤100 válido, `phone` ≤15, `address` ≤120 (todos requeridos) |
| C-07 | Paginación con `getSafePagination` (cap 100)                                     |

---

## 5. Stack Tecnológico

Express, Prisma (`$queryRaw`, `findMany`, `create`, `update`, `delete`), PostgreSQL, Joi, React, RTK Query, React Hook Form + Zod, react-i18next, shadcn/ui.

---

## 6. Arquitectura del Módulo

```
apps/server/src/modules/clients/
├── types.ts                   # Client, ClientListRow, inputs, filtros
├── dao.ts                     # listado raw + count, filters, create/update/delete
├── service.ts                 # paginación, createdOn/updatedOn
├── controller.ts              # 5 handlers
├── routes.ts                  # 5 rutas + RBAC + Joi
└── schemas/clients.joi.ts     # filters, create, update

apps/client/src/modules/clients/
├── api/clientsApi.js          # 5 endpoints RTK Query (tag 'Clients')
├── pages/Clients.jsx          # 312 LOC
├── components/ClientsDatatable.jsx, ClientsDialog.jsx (425 LOC), ClientsFiltersForm.jsx
└── utils/schema.js
```

---

## 7. Building Blocks — Server

### Router (routes.ts)

Middleware global: `router.use(verifyToken)`.

| Método | Ruta              | Middlewares                                                                                         | Handler                |
| ------ | ----------------- | --------------------------------------------------------------------------------------------------- | ---------------------- |
| GET    | `/`               | RBAC `{ADMIN,MANAGER,USER + canViewClient}` → `validateQueryParams(clientFiltersSchema)`            | `getAllClients`        |
| GET    | `/clientsFilters` | RBAC `{ADMIN,MANAGER,USER + canViewClient}`                                                         | `getAllClientsFilters` |
| POST   | `/`               | RBAC `{ADMIN,MANAGER + canCreateClient}` → `validateSchema(clientCreateSchema)`                     | `createClient`         |
| PATCH  | `/:id`            | RBAC `{ADMIN,MANAGER + canEditClient}` → `validatePathParam` → `validateSchema(clientUpdateSchema)` | `updateClientById`     |
| DELETE | `/:id`            | RBAC `{ADMIN,MANAGER + canDeleteClient}` → `validatePathParam`                                      | `deleteClientById`     |

### Controller (controller.ts)

- `getAllClients(req.safeQuery)` → `200 { dataList, total }`.
- `getAllClientsFilters()` → `200` lista completa.
- `createClient(body + createdBy: req.userId)` → `201` cliente creado.
- `updateClientById(id, body + updatedBy: req.userId)` → `200`.
- `deleteClientById(id)` → `200` (eliminado/mensaje).

### Service (service.ts)

- `getAllClients(filters)`: `getSafePagination`, guard `take > 0`, DAO.
- `getAllClientsFilters()`: DAO.
- `createClient(data)`: añade `createdOn = new Date()`; DAO create.
- `updateClientById(id, data)`: añade `updatedOn = new Date()`; DAO update.
- `deleteClientById(id)`: DAO delete físico.

### DAO (dao.ts)

- `getAllClients(filters, take, skip)`: `$queryRaw` con joins a `users` (2 alias: creador/actualizador); filtros `c."name" ILIKE ${filters.name}` y `c."email" ILIKE ${filters.email}` (**sin `%` around** → M-1); `ORDER BY createdOn DESC`; `LIMIT/OFFSET`; `count` separado con Prisma `where` (`contains mode insensitive`).
- `getAllClientsFilters`: `clients.findMany()`.
- `createClient`: `clients.create`.
- `updateClientById`: `clients.update`.
- `deleteClientById`: `clients.delete`.

### Tipos (types.ts)

`Client`, `ClientListRow` (+ nombres de usuarios), `CreateClientInput`, `UpdateClientInput`, `ClientFilters`, `ClientDaoFilters`, `CreateClientData`, `UpdateClientData`, `ClientServiceResult`.

### Validación Joi (schemas/clients.joi.ts)

```ts
clientFiltersSchema: name (≤100 allow ''), email (email allow ''), limit (1..100), page (1..1000)
clientCreateSchema:  name (≤100 req), email (req), phone (≤15 req), address (≤120 req)
clientUpdateSchema:  parcial, min1 por campo (sin .min(1) global)
```

---

## 8. Building Blocks — Client

### RTK Query (api/clientsApi.js)

Tag `Clients`. Endpoints: `getAllClients` (`GET /clients` params), `getAllClientsFilters` (`GET /clients/clientsFilters`), `createClient` (`POST /clients/`), `updateClientById` (`PATCH /clients/:id`), `deleteClientById` (`DELETE /clients/:id`).

### Página y componentes

- **pages/Clients.jsx** (312 LOC): listado paginado, filtros, diálogo, alertas.
- **ClientsDatatable.jsx** (78 LOC): tabla de clientes.
- **ClientsDialog.jsx** (425 LOC): formulario `name`, `email`, `phone`, `address`.
- **ClientsFiltersForm.jsx** (144 LOC): filtros `name`, `email`.

### Utils (utils/schema.js)

`ClientSchema` Zod: `name` min1, `email` email, `phone` min1, `address` min1, `.passthrough()`; `ClientsFiltersSchema`: `name?`, `email?`.

---

## 9. Modelo de Datos

### `clients` (schema.prisma:620-635)

| Columna     | Tipo      | Constraints / default        |
| ----------- | --------- | ---------------------------- |
| `id`        | Int       | PK autoincrement             |
| `name`      | String    | VarChar(100)                 |
| `email`     | String    | VarChar(100) — **no UNIQUE** |
| `phone`     | String    | VarChar(15)                  |
| `address`   | String    | VarChar(120)                 |
| `createdBy` | Int       | FK → users.id                |
| `createdOn` | DateTime  | Timestamp(3)                 |
| `updatedBy` | Int?      | FK → users.id                |
| `updatedOn` | DateTime? | Timestamp(3)                 |

Sin soft-delete ni índice específico (solo PK).

### Relaciones

`clients` N:1 `users` (`userClientCreated`/`Updated`), 1:N `sale` (`saleClient`), 1:N `clientOrder` (`orderClient`). Borrar un cliente con ventas/pedidos puede fallar por FK (`P2003`).

---

## 10. Contratos de API

Base `/api/v1` · Auth Bearer · CSRF en mutaciones.

### `GET /clients`

Query (whitelist): `name?` (≤100), `email?`, `page?` 1..1000, `limit?` 1..100 (default 20).
`200` → `{ dataList: [cliente + userClientCreatedName + userClientUpdatedName], total }` · `400` · `401` · `403`.

### `GET /clients/clientsFilters`

`200` → `[clients]` completo.

### `POST /clients`

Body: `{ name, email, phone, address }` (todos requeridos y acotados).
`201` → cliente creado · `400` · `401` · `403`.

### `PATCH /clients/:id`

Path numérico. Body parcial (mismos campos). `200` → cliente actualizado · `400` · `401` · `403` · `404`/`204`.

### `DELETE /clients/:id`

`200` → eliminado/mensaje · `401` · `403` · `404` · error FK si tiene ventas/pedidos.

---

## 11. Validación

### Joi (Server) — `schemas/clients.joi.ts`

Como en §7; `allowUnknown:false`. Email con formato válido; longitudes máximas; sin regla `.min(1)` global en update (un PATCH `{}` pasa).

### Zod (Client) — `utils/schema.js`

`ClientSchema` (min1, email válido, `.passthrough()`), `ClientsFiltersSchema`. No aplica límites máximos de longitud del server.

**Mismatch conocido:** el cliente no limita longitudes (100/15/120); el server sí → error 400 si se excede.

---

## 12. Seguridad

**Limpio (verificado):**

- Auth: `router.use(verifyToken)`.
- Authz: RBAC por endpoint; mutaciones (POST/PATCH/DELETE) solo ADMIN/MANAGER; GET también USER; fail-closed.
- SQL: `$queryRaw` con `Prisma.sql` parametrizado (bindings, sin concatenación).
- Path param validado (`validatePathParam`).
- `createdBy`/`updatedBy` desde JWT (`req.userId`).
- Paginación acotada en service.

**Hallazgos:**

- **[LOW] A03** — `$queryRaw` con `ILIKE ${filters.name}` sin comodines: no es inyección (parametrizado), pero búsqueda no coincide con la semántica esperada (M-1).
- **[LOW] A01** — bypass admin en `verifyRole.ts` por `isAdmin`/`roleId===1`/`jwtId===1`.
- **[MEDIUM] A04** — rate limiter general no registrado.
- **[LOW] A01** — borrado físico sin log; email sin unicidad permite duplicados.

---

## 13. Bugs y Deuda Técnica (estado real)

### CRITICAL / HIGH

Ninguno identificado.

### MEDIUM

- **M-1** `[correctness]` — Búsqueda inconsistente: `getAllClients` filtra en SQL con `ILIKE ${name}` **sin `%...%`** (coincidencia exacta case-insensitive), mientras el `count` usa `contains mode insensitive` (substring) y el cliente espera búsqueda parcial. Resultado: `dataList` y `total` no cuadran y filas esperadas no aparecen. Fix: usar `ILIKE ${'%' + name + '%'}` (el `email` también).
- **M-2** `[domain:invariant]` — `clients.email` no es UNIQUE en BD; dos clientes pueden compartir email. Si se requiere unicidad, añadir constraint con migración (decisión de dominio).
- **M-3** `[correctness]` — `DELETE /clients/:id` con ventas/pedidos: `P2003` no mapeado a 409 con mensaje claro. Fix: comprobar dependencias o mapear error.
- **M-4** `[correctness]` — `clientUpdateSchema` sin `.min(1)` global: `PATCH {}` actualiza `updatedOn` sin cambios reales.
- **M-5** `[domain:audit]` — borrado físico sin trazabilidad.

### LOW / NIT

- **LOW** — `service.ts`: guard `take <= 0` inalcanzable.
- **LOW** — `getAllClientsFilters` devuelve todos los campos (sin proyección).
- **LOW** — `dao.ts`: listado SQL vs `count` duplican filtros (riesgo de drift; ya causó M-1).
- **NIT** — `clientsApi.js`: comentarios "tag 'Notes'".
- **NIT** — `clients.joi.ts`: update permite `email: ''`? Joi `.min(1)` tras `.email()` lo rechaza; ok.
- **NIT** — `ClientsDialog.jsx` 425 LOC sin tests propios.

### Reglas de negocio (invariantes)

| #   | Regla                                                           | Cumple?                |
| --- | --------------------------------------------------------------- | ---------------------- |
| R1  | `name`, `email`, `phone`, `address` requeridos                  | ✅ Joi create + Zod    |
| R2  | Email con formato válido                                        | ✅ Joi + Zod           |
| R3  | Longitudes máximas 100/15/120                                   | ✅ Joi; ❌ Zod cliente |
| R4  | `createdBy`/`updatedBy` del token                               | ✅ controller/service  |
| R5  | `createdOn`/`updatedOn` automáticos                             | ✅ service             |
| R6  | Búsqueda parcial case-insensitive coherente entre filas y total | ❌ (M-1)               |
| R7  | Email único                                                     | ❌ no hay UNIQUE (M-2) |
| R8  | Paginación acotada                                              | ✅ `getSafePagination` |
| R9  | Borrado con trazabilidad                                        | ❌ delete físico (M-5) |

---

## 14. Cobertura y Tests

- **Server**: sin tests unitarios/integración propios de `clients`; cobertura indirecta por `tests/integration/sales/sales-purchase-status.integration.test.ts` y autorización.
- **Client**: `ClientsDatatable.ui.test.jsx` (+ snapshot). Sin tests de `ClientsDialog`, `ClientsFiltersForm`, `schema`.
- **E2E**: sin spec propia.

---

## 15. Seguridad y Permisos (detalle)

Permisos seedeados: `canViewClient`, `canCreateClient`, `canEditClient`, `canDeleteClient`. Roles: `ADMIN`, `MANAGER`, `USER` en GET; `ADMIN`, `MANAGER` en POST/PATCH/DELETE. `verifyRole`: ADMIN bypass; no-admin requiere rol + permiso (fail-closed). Sin gating de permisos en frontend.

---

## 16. Glosario

| Término            | Definición                                             |
| ------------------ | ------------------------------------------------------ |
| **Cliente**        | Entidad comercial compradora (`clients`)               |
| **clientsFilters** | Endpoint de catálogo completo para selects del cliente |
| **ClientListRow**  | Fila de listado con nombres de usuarios creador/editor |
| **ILIKE**          | Comparación case-insensitive de PostgreSQL             |

---

## 17. Apéndices

### Archivos (LOC)

```
SERVER: types.ts, dao.ts, service.ts, controller.ts, routes.ts,
        schemas/clients.joi.ts
CLIENT: api/clientsApi.js (75), pages/Clients.jsx (312),
        ClientsDatatable.jsx (78), ClientsDialog.jsx (425),
        ClientsFiltersForm.jsx (144), utils/schema.js (29)
```

### Middleware Stack (global, app.ts)

`helmet` → `permissions-policy` → `express.urlencoded` → `express.json` → `cookieParser` → `cors` → `telemetry` → `csrfConditional` en `/api/v1` → rutas → 404 → `sentry` → `errorHandler`. Router de clients: `verifyToken` global + RBAC/Joi por ruta.

### Referencias

- `docs/application-context.md` §4, §8
- `apps/server/prisma/schema.prisma:620-635`
- `apps/server/src/modules/sales/`, `apps/server/src/modules/clientOrder/` (relaciones)
- `openspec/changes/adjust-global-rate-limit/`
