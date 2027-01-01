# Módulo: Departments (Departamentos) — Server-only

> Documentación técnica **actualizada** del módulo **Departments**.
> arc42 / C4 / IEEE 1016 · Backend + consumidores frontend (módulo `employeeCatalogs`).
> Backend: `apps/server/src/modules/departments/` (TypeScript). Sin módulo cliente propio.
> **Estado real**: catálogo CRUD operativo; UI en `apps/client/src/modules/employeeCatalogs/`. Última revisión: 2026-12-28.

---

## 1. Metadatos

| Campo            | Valor                                                                               |
| ---------------- | ----------------------------------------------------------------------------------- |
| **Módulo**       | `departments` (server-only)                                                         |
| **Estado real**  | Operativo (catálogo con filtros, paginación y opciones para selects)                |
| **Path Server**  | `apps/server/src/modules/departments/` (`.ts`)                                      |
| **Path Client**  | No aplica (UI en `apps/client/src/modules/employeeCatalogs/`)                       |
| **Base URL API** | `/api/v1/departments`                                                               |
| **Mounted at**   | `apps/server/src/routes/v1/index.ts:49` → `router.use('/departments', departments)` |

---

## 2. Introducción y Objetivos

Catálogo de **departamentos** de la organización: código corto único (`code`), nombre (`name`) y bandera `active`. Se usa como catálogo obligatorio de `employees.departmentId`.

**Funcionalidades previstas:**

- Listado paginado con filtros `code`, `name` (contains insensitive) y `active`.
- Endpoint de opciones sin paginar (`GET /departments/options`) para selects.
- Alta, edición parcial (incluida desactivación) y borrado.
- Validación Joi (`code` ≤20, `name` ≤100, `active` bool).

**Funcionalidades operativas hoy:** todas las anteriores.

---

## 3. Contexto y Alcance

```
[Admin/Manager] ──JWT──▶ departments ──▶ /api/v1/departments
                                   └── 1:N ──▶ employees (departmentId, onDelete: Restrict)
```

**In-Scope**: CRUD del catálogo, opciones para selects, paginación/filtros, RBAC.
**Out-of-Scope**: asignación de empleados (módulo `employees`), organigrama, jerarquía entre departamentos, presupuestos.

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
| C-07 | `onDelete: Restrict` desde `employees.departmentId`: no se puede borrar un departamento en uso                                           |

---

## 5. Stack Tecnológico

Express, Prisma, PostgreSQL, Joi, TypeScript estricto.

---

## 6. Arquitectura del Módulo

```
apps/server/src/modules/departments/
├── types.ts
├── dao.ts                              # findMany+count (tx), CRUD, options, exists
├── service.ts                          # paginación, createdOn/updatedOn
├── controller.ts                       # 5 handlers
├── routes.ts                           # 5 rutas + RBAC + Joi
└── schemas/departments.joi.ts (+ unit test)
```

Consumidor cliente: `apps/client/src/modules/employeeCatalogs/` (CRUD UI) y `employeesApi.js` (endpoints `/departments*`).

---

## 7. Building Blocks — Server

### Router (routes.ts)

Middleware global: `router.use(verifyToken)`.

| Método | Ruta       | Middlewares                                                                                               | Handler                |
| ------ | ---------- | --------------------------------------------------------------------------------------------------------- | ---------------------- |
| GET    | `/`        | RBAC `{ADMIN,MANAGER + canViewEmployee}` → `validateQueryParams(departmentFiltersSchema)`                 | `getAllDepartments`    |
| POST   | `/`        | RBAC `{ADMIN,MANAGER + canCreateEmployee}` → `validateSchema(departmentCreateSchema)`                     | `createDepartment`     |
| PATCH  | `/:id`     | RBAC `{ADMIN,MANAGER + canEditEmployee}` → `validatePathParam` → `validateSchema(departmentUpdateSchema)` | `updateDepartmentById` |
| DELETE | `/:id`     | RBAC `{ADMIN,MANAGER + canDeleteEmployee}` → `validatePathParam`                                          | `deleteDepartmentById` |
| GET    | `/options` | RBAC `{ADMIN,MANAGER + canViewEmployee}`                                                                  | `getDepartmentOptions` |

### Controller (controller.ts)

`getAllDepartments(req.safeQuery)` → `200 { dataList, total }` · `createDepartment` → `201` · `updateDepartmentById` → `200` · `deleteDepartmentById` → `200` · `getDepartmentOptions` → `200 { dataList: [{id,name,active}], total }`.

### Service (service.ts)

- `getAllDepartments(filters)`: `getSafePagination`, guard `take > 0`, DAO.
- `createDepartment(data)`: DAO con `createdOn = new Date()`.
- `updateDepartmentById(id, data)`: DAO con `Number(id)`, `updatedOn`.
- `deleteDepartmentById(id)`: DAO.
- `getDepartmentOptions()`: DAO sin paginación (catálogo pequeño; un cap de página ocultaría filas en el formulario de empleado).

### DAO (dao.ts)

- `buildDepartmentWhere`: `code`/`name` `contains` + `mode: 'insensitive'`, `active` exacto.
- `getAllDepartments`: `$transaction([findMany(orderBy name asc, take, skip), count])`.
- `createDepartment`: `departments.create` (`active` opcional).
- `updateDepartmentById`: update parcial + `updatedOn`.
- `deleteDepartmentById`: delete físico.
- `getDepartmentOptions`: `findMany(select id/name/active, orderBy name)`; `total = length`.
- `departmentExists(id)`: count > 0.

### Validación Joi (schemas/departments.joi.ts)

```ts
departmentFiltersSchema: code (≤20, allow ''), name (≤100, allow ''), active (bool),
                         limit (1..100), page (1..1000)
departmentCreateSchema:  code (≤20 req), name (≤100 req), active? (bool)
departmentUpdateSchema:  code/name (min1, ≤max opcionales), active?; .min(1)
```

---

## 8. Building Blocks — Client

**No aplica** como módulo cliente propio. La UI de gestión de departamentos (alta, edición, borrado, listado) vive en `apps/client/src/modules/employeeCatalogs/` y consume `/departments` mediante los endpoints definidos en `apps/client/src/modules/employees/api/employeesApi.js` (`/departments`, `/departments/options`, `/departments/:id`). El formulario de empleados (`EmployeesDialog.jsx`) usa las opciones del catálogo.

---

## 9. Modelo de Datos

### `departments` (schema.prisma:659-667)

| Columna     | Tipo      | Constraints / default |
| ----------- | --------- | --------------------- |
| `id`        | Int       | PK autoincrement      |
| `code`      | String    | UNIQUE VarChar(20)    |
| `name`      | String    | VarChar(100)          |
| `active`    | Boolean   | default `true`        |
| `createdOn` | DateTime  | Timestamp(3)          |
| `updatedOn` | DateTime? | Timestamp(3)          |

### Relaciones

`departments` 1:N `employees` (`employeeDepartment`), con `onDelete: Restrict` en la FK.

---

## 10. Contratos de API

Base `/api/v1` · Auth Bearer · CSRF en mutaciones.

### `GET /departments`

Query (whitelist): `code?`, `name?`, `active?`, `limit?` 1..100, `page?` 1..1000.
`200` → `{ dataList: [Department], total }` (orden por `name` asc).

### `GET /departments/options`

`200` → `{ dataList: [{ id, name, active }], total }` sin paginar.

### `POST /departments`

Body `{ code (≤20 req), name (≤100 req), active? }`. `201` → creado · `400` Joi · `409` (no mapeado; P2002 code duplicado) · `401` · `403`.

### `PATCH /departments/:id`

Body parcial `.min(1)`. `200` → actualizado · `400` · `401` · `403` · `404`/`500` si no existe (P2025 no mapeado).

### `DELETE /departments/:id`

`200` → eliminado · error si tiene empleados asociados (FK Restrict) · `401` · `403` · `404`/`500` si no existe.

---

## 11. Validación

### Joi (Server) — `schemas/departments.joi.ts`

`allowUnknown:false`; `departmentUpdateSchema.min(1)` rechaza body vacío (cubierto por test unitario).

**No hay validación en cliente propia del módulo** (consumido por `employeeCatalogs`).

---

## 12. Seguridad

**Limpio (verificado):**

- Auth: `router.use(verifyToken)`.
- Authz: RBAC por endpoint; solo ADMIN/MANAGER; reutiliza permisos de empleados; fail-closed.
- Prisma parametrizado; sin SQL crudo.
- Path param validado (`validatePathParam`).
- `GET /options` protegido por RBAC (no expuesto a USER).

**Hallazgos:**

- **[LOW] A01** — bypass admin en `verifyRole.ts` por `isAdmin`/`roleId===1`/`jwtId===1`.
- **[MEDIUM] A04** — rate limiter general no registrado.
- **[LOW] A01** — borrado físico sin auditoría; errores Prisma P2002/P2003/P2025 no mapeados (respuesta genérica 500).

---

## 13. Bugs y Deuda Técnica (estado real)

### CRITICAL / HIGH

Ninguno identificado.

### MEDIUM

- **M-1** `[design]` — El catálogo reutiliza los permisos de `employees` (`canViewEmployee`, etc.) en lugar de permisos propios (`canViewDepartments`...). Un rol con permisos de empleado gestiona departamentos sin control granular.
- **M-2** `[correctness]` — `updateDepartmentById`/`deleteDepartmentById` no traducen P2025 (id inexistente) a 404 ni P2002 (`code` duplicado) a 409 ni P2003 (departamento en uso) a 409: el errorHandler devuelve 500 genérico.
- **M-3** `[design]` — La UI de departamentos vive en `employeeCatalogs` y la API en `employeesApi.js`; responsabilidad repartida entre dos módulos cliente.

### LOW / NIT

- **LOW** — `service.ts`: guard `take <= 0` inalcanzable.
- **LOW** — Sin orden configurable (siempre `name asc`).
- **LOW** — `createdOn`/`updatedOn` sin auditoría de usuario (modelo sin `createdBy/updatedBy`).
- **LOW** — `departmentFiltersSchema`: `active` booleano sin `allow('')`; un query `?active=` puede fallar la validación.
- **NIT** — JSDoc de controller/routes extenso con ejemplos genéricos.

### Reglas de negocio (invariantes)

| #   | Regla                                        | Cumple?                    |
| --- | -------------------------------------------- | -------------------------- |
| R1  | `code` único ≤20 y `name` ≤100               | ✅ BD/Joi (sin mapeo 409)  |
| R2  | No borrar departamento con empleados         | ✅ FK Restrict (error 500) |
| R3  | `createdOn` al crear y `updatedOn` al editar | ✅ service                 |
| R4  | Opciones sin paginar para selects            | ✅ `/options`              |
| R5  | `active=false` permite ocultar sin borrar    | ✅                         |
| R6  | Borrado con trazabilidad                     | ❌ delete físico           |

---

## 14. Cobertura y Tests

- **Server**: `schemas/departments.joi.unit.test.ts`. Integración en `tests/integration/employees/employee-catalogs*.integration.test.ts` (backfill/uso de catálogos).
- **Client**: cubierto indirectamente por `employeeCatalogs` (ver `docs/modules/employeeCatalogs.md`).

---

## 15. Seguridad y Permisos (detalle)

Roles: `ADMIN`, `MANAGER`. Permisos reutilizados de empleados: `canViewEmployee` (GET `/`, GET `/options`), `canCreateEmployee` (POST), `canEditEmployee` (PATCH), `canDeleteEmployee` (DELETE). `verifyRole`: ADMIN bypass; no-admin requiere rol + permiso (fail-closed).

---

## 16. Glosario

| Término        | Definición                                                    |
| -------------- | ------------------------------------------------------------- |
| **department** | Departamento organizativo del catálogo                        |
| **options**    | Listado `{ id, name, active }` sin paginar para selects       |
| **active**     | Bandera de vigencia; los inactivos permanecen para históricos |

---

## 17. Apéndices

### Archivos

```
SERVER: types.ts, dao.ts, service.ts, controller.ts, routes.ts,
        schemas/departments.joi.ts, schemas/departments.joi.unit.test.ts
CLIENT: no aplica (UI en apps/client/src/modules/employeeCatalogs/)
```

### Middleware Stack (global, app.ts)

`helmet` → `permissions-policy` → `express.urlencoded` → `express.json` → `cookieParser` → `cors` → `telemetry` → `csrfConditional` en `/api/v1` → rutas → 404 → `sentry` → `errorHandler`. Router de departments: `verifyToken` global + RBAC/Joi por ruta.

### Referencias

- `apps/server/prisma/schema.prisma:659-667`
- `docs/modules/employees.md`, `docs/modules/positions.md`, `docs/modules/employeeCatalogs.md`
