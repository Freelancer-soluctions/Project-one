# Módulo: Positions (Puestos) — Server-only

> Documentación técnica **actualizada** del módulo **Positions**.
> arc42 / C4 / IEEE 1016 · Backend + consumidores frontend (módulo `employeeCatalogs`).
> Backend: `apps/server/src/modules/positions/` (TypeScript). Sin módulo cliente propio.
> **Estado real**: catálogo CRUD operativo; UI en `apps/client/src/modules/employeeCatalogs/`. Última revisión: 2026-12-28.

---

## 1. Metadatos

| Campo            | Valor                                                                           |
| ---------------- | ------------------------------------------------------------------------------- |
| **Módulo**       | `positions` (server-only)                                                       |
| **Estado real**  | Operativo (catálogo con filtros, paginación y opciones para selects)            |
| **Path Server**  | `apps/server/src/modules/positions/` (`.ts`)                                    |
| **Path Client**  | No aplica (UI en `apps/client/src/modules/employeeCatalogs/`)                   |
| **Base URL API** | `/api/v1/positions`                                                             |
| **Mounted at**   | `apps/server/src/routes/v1/index.ts:48` → `router.use('/positions', positions)` |

---

## 2. Introducción y Objetivos

Catálogo de **puestos de trabajo**: `code` corto único, `name` y `active`. Es catálogo obligatorio de `employees.positionId`.

**Funcionalidades previstas:**

- Listado paginado con filtros `code`, `name` (contains insensitive) y `active`.
- Opciones sin paginar (`GET /positions/options`) para selects.
- Alta, edición parcial (incluida desactivación) y borrado.

**Funcionalidades operativas hoy:** todas las anteriores.

---

## 3. Contexto y Alcance

```
[Admin/Manager] ──JWT──▶ positions ──▶ /api/v1/positions
                                 └── 1:N ──▶ employees (positionId, onDelete: Restrict)
```

**In-Scope**: CRUD del catálogo, opciones para selects, paginación/filtros, RBAC.
**Out-of-Scope**: asignación de empleados (módulo `employees`), niveles salariales, jerarquía de puestos, funciones del puesto.

---

## 4. Restricciones

| ID   | Restricción                                                                                                                              |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| C-01 | PostgreSQL + Prisma ORM                                                                                                                  |
| C-02 | Express + TypeScript                                                                                                                     |
| C-03 | `verifyToken` en todo el router                                                                                                          |
| C-04 | Roles ADMIN/MANAGER; permisos reutilizados de empleados (`canViewEmployee`, `canCreateEmployee`, `canEditEmployee`, `canDeleteEmployee`) |
| C-05 | `code` ≤20 único, `name` ≤100; `active` default `true`                                                                                   |
| C-06 | Paginación con `getSafePagination` (cap 100)                                                                                             |
| C-07 | `onDelete: Restrict` desde `employees.positionId`: no se puede borrar un puesto en uso                                                   |

---

## 5. Stack Tecnológico

Express, Prisma, PostgreSQL, Joi, TypeScript estricto.

---

## 6. Arquitectura del Módulo

```
apps/server/src/modules/positions/
├── types.ts
├── dao.ts                              # findMany+count (tx), CRUD, options, exists
├── service.ts                          # paginación, createdOn/updatedOn
├── controller.ts                       # 5 handlers
├── routes.ts                           # 5 rutas + RBAC + Joi
└── schemas/positions.joi.ts (+ unit test)
```

Consumidor cliente: `apps/client/src/modules/employeeCatalogs/` (CRUD UI) y `employeesApi.js` (endpoints `/positions*`).

---

## 7. Building Blocks — Server

### Router (routes.ts)

Middleware global: `router.use(verifyToken)`.

| Método | Ruta       | Middlewares                                                                                             | Handler              |
| ------ | ---------- | ------------------------------------------------------------------------------------------------------- | -------------------- |
| GET    | `/`        | RBAC `{ADMIN,MANAGER + canViewEmployee}` → `validateQueryParams(positionFiltersSchema)`                 | `getAllPositions`    |
| POST   | `/`        | RBAC `{ADMIN,MANAGER + canCreateEmployee}` → `validateSchema(positionCreateSchema)`                     | `createPosition`     |
| PATCH  | `/:id`     | RBAC `{ADMIN,MANAGER + canEditEmployee}` → `validatePathParam` → `validateSchema(positionUpdateSchema)` | `updatePositionById` |
| DELETE | `/:id`     | RBAC `{ADMIN,MANAGER + canDeleteEmployee}` → `validatePathParam`                                        | `deletePositionById` |
| GET    | `/options` | RBAC `{ADMIN,MANAGER + canViewEmployee}`                                                                | `getPositionOptions` |

### Controller (controller.ts)

`getAllPositions(req.safeQuery)` → `200 { dataList, total }` · `createPosition` → `201` · `updatePositionById` → `200` · `deletePositionById` → `200` · `getPositionOptions` → `200 { dataList: [{id,name,active}], total }`.

### Service (service.ts)

- `getAllPositions(filters)`: `getSafePagination`, guard `take > 0`, DAO.
- `createPosition(data)`: DAO con `createdOn = new Date()`.
- `updatePositionById(id, data)`: DAO con `Number(id)`, `updatedOn`.
- `deletePositionById(id)`: DAO.
- `getPositionOptions()`: DAO sin paginación (catálogo pequeño).

### DAO (dao.ts)

- `buildPositionWhere`: `code`/`name` `contains` insensitive, `active` exacto.
- `getAllPositions`: `$transaction([findMany(orderBy name asc), count])`.
- `createPosition` / `updatePositionById` (parcial + `updatedOn`) / `deletePositionById` (físico).
- `getPositionOptions`: `findMany(select id/name/active, orderBy name)`; `total = length`.
- `positionExists(id)`: count > 0.

### Validación Joi (schemas/positions.joi.ts)

```ts
positionFiltersSchema: code (≤20, allow ''), name (≤100, allow ''), active (bool),
                       limit (1..100), page (1..1000)
positionCreateSchema:  code (≤20 req), name (≤100 req), active? (bool)
positionUpdateSchema:  code/name (min1, ≤max opcionales), active?; .min(1)
```

---

## 8. Building Blocks — Client

**No aplica** como módulo cliente propio. La UI de gestión de puestos vive en `apps/client/src/modules/employeeCatalogs/` y consume `/positions` mediante los endpoints de `apps/client/src/modules/employees/api/employeesApi.js` (`/positions`, `/positions/options`, `/positions/:id`). `EmployeesDialog.jsx` usa las opciones del catálogo.

---

## 9. Modelo de Datos

### `positions` (schema.prisma:647-658)

| Columna     | Tipo      | Constraints / default |
| ----------- | --------- | --------------------- |
| `id`        | Int       | PK autoincrement      |
| `code`      | String    | UNIQUE VarChar(20)    |
| `name`      | String    | VarChar(100)          |
| `active`    | Boolean   | default `true`        |
| `createdOn` | DateTime  | Timestamp(3)          |
| `updatedOn` | DateTime? | Timestamp(3)          |

### Relaciones

`positions` 1:N `employees` (`employeePosition`), `onDelete: Restrict`.

---

## 10. Contratos de API

Base `/api/v1` · Auth Bearer · CSRF en mutaciones.

### `GET /positions`

Query (whitelist): `code?`, `name?`, `active?`, `limit?` 1..100, `page?` 1..1000.
`200` → `{ dataList: [Position], total }` (orden `name` asc).

### `GET /positions/options`

`200` → `{ dataList: [{ id, name, active }], total }`.

### `POST /positions`

Body `{ code (≤20 req), name (≤100 req), active? }`. `201` · `400` Joi · `409` (no mapeado; `code` duplicado) · `401` · `403`.

### `PATCH /positions/:id`

Body parcial `.min(1)`. `200` · `400` · `401` · `403` · `404`/`500` si no existe (P2025 no mapeado).

### `DELETE /positions/:id`

`200` · error si hay empleados asociados (FK Restrict) · `401` · `403` · `404`/`500`.

---

## 11. Validación

### Joi (Server) — `schemas/positions.joi.ts`

`allowUnknown:false`; `positionUpdateSchema.min(1)` rechaza body vacío (test unitario).

**No hay validación en cliente propia del módulo.**

---

## 12. Seguridad

**Limpio (verificado):**

- Auth: `router.use(verifyToken)`.
- Authz: RBAC por endpoint; solo ADMIN/MANAGER; permisos de empleados; fail-closed.
- Prisma parametrizado; sin SQL crudo.
- Path param validado (`validatePathParam`).
- `GET /options` protegido por RBAC.

**Hallazgos:**

- **[LOW] A01** — bypass admin en `verifyRole.ts` por `isAdmin`/`roleId===1`/`jwtId===1`.
- **[MEDIUM] A04** — rate limiter general no registrado.
- **[LOW] A01** — borrado físico sin auditoría; P2002/P2003/P2025 sin mapear.

---

## 13. Bugs y Deuda Técnica (estado real)

### CRITICAL / HIGH

Ninguno identificado.

### MEDIUM

- **M-1** `[design]` — Reutiliza permisos de `employees` en lugar de permisos propios de catálogo.
- **M-2** `[correctness]` — P2025/P2002/P2003 no mapeados a 404/409 (respuesta 500 genérica).
- **M-3** `[design]` — UI en `employeeCatalogs` y API en `employeesApi.js`; responsabilidad repartida.

### LOW / NIT

- **LOW** — `service.ts`: guard `take <= 0` inalcanzable.
- **LOW** — Orden fijo `name asc`.
- **LOW** — Modelo sin `createdBy/updatedBy`.
- **LOW** — `active` sin `allow('')` en filtros.
- **NIT** — JSDoc extenso en routes/controller.

### Reglas de negocio (invariantes)

| #   | Regla                            | Cumple?                    |
| --- | -------------------------------- | -------------------------- |
| R1  | `code` único ≤20 y `name` ≤100   | ✅ BD/Joi (sin mapeo 409)  |
| R2  | No borrar puesto con empleados   | ✅ FK Restrict (error 500) |
| R3  | `createdOn`/`updatedOn`          | ✅ service                 |
| R4  | Opciones sin paginar             | ✅ `/options`              |
| R5  | `active=false` oculta sin borrar | ✅                         |
| R6  | Borrado con trazabilidad         | ❌ delete físico           |

---

## 14. Cobertura y Tests

- **Server**: `schemas/positions.joi.unit.test.ts`. Integración indirecta en `tests/integration/employees/employee-catalogs*.integration.test.ts`.
- **Client**: cubierto vía `employeeCatalogs`.

---

## 15. Seguridad y Permisos (detalle)

Roles: `ADMIN`, `MANAGER`. Permisos reutilizados de empleados: `canViewEmployee` (GET `/`, GET `/options`), `canCreateEmployee`, `canEditEmployee`, `canDeleteEmployee`. `verifyRole`: ADMIN bypass; no-admin requiere rol + permiso (fail-closed).

---

## 16. Glosario

| Término      | Definición                                              |
| ------------ | ------------------------------------------------------- |
| **position** | Puesto de trabajo del catálogo                          |
| **options**  | Listado `{ id, name, active }` sin paginar para selects |
| **active**   | Bandera de vigencia                                     |

---

## 17. Apéndices

### Archivos

```
SERVER: types.ts, dao.ts, service.ts, controller.ts, routes.ts,
        schemas/positions.joi.ts, schemas/positions.joi.unit.test.ts
CLIENT: no aplica (UI en apps/client/src/modules/employeeCatalogs/)
```

### Middleware Stack (global, app.ts)

`helmet` → `permissions-policy` → `express.urlencoded` → `express.json` → `cookieParser` → `cors` → `telemetry` → `csrfConditional` en `/api/v1` → rutas → 404 → `sentry` → `errorHandler`. Router de positions: `verifyToken` global + RBAC/Joi por ruta.

### Referencias

- `apps/server/prisma/schema.prisma:647-658`
- `docs/modules/employees.md`, `docs/modules/departments.md`, `docs/modules/employeeCatalogs.md`
