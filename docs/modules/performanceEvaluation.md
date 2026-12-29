# Módulo: PerformanceEvaluation (Evaluación de Desempeño) — Server + Client

> Documentación técnica **actualizada** del módulo **PerformanceEvaluation**.
> arc42 / C4 / IEEE 1016 · End-to-end (frontend → backend).
> Backend: `apps/server/src/modules/performanceEvaluation/` (TypeScript). Client: `apps/client/src/modules/performanceEvaluation/`.
> **Estado real**: CRUD de evaluaciones operativo; filtros de fecha con mismatch de nombres (ver §13). Última revisión: 2026-12-28.

---

## 1. Metadatos

| Campo            | Valor                                                                                                    |
| ---------------- | -------------------------------------------------------------------------------------------------------- |
| **Módulo**       | `performanceEvaluation`                                                                                  |
| **Estado real**  | Operativo con hallazgo en filtros de fecha                                                               |
| **Path Server**  | `apps/server/src/modules/performanceEvaluation/` (`.ts`)                                                 |
| **Path Client**  | `apps/client/src/modules/performanceEvaluation/` (`.jsx`, `.js`)                                         |
| **Base URL API** | `/api/v1/performance-evaluation`                                                                         |
| **Mounted at**   | `apps/server/src/routes/v1/index.ts:57` → `router.use('/performance-evaluation', performanceEvaluation)` |

---

## 2. Introducción y Objetivos

Registro de **evaluaciones de desempeño** por empleado: fecha (`date`), calificación entera (`calification` 1..10) y comentarios (`comments ≤200`), con trazabilidad de creación/edición (`createdBy/createdOn`, `updatedBy/updatedOn`).

**Funcionalidades previstas:**

- Listado paginado con filtros `employeeId`, `fromDate`, `toDate` (rango sobre `date`).
- Alta, edición parcial y borrado.
- Listado con nombre de empleado y usuarios de creación/edición.

**Funcionalidades operativas hoy:** CRUD y listado; los filtros de fecha enviados como `fromDate`/`toDate` no se aplican (M-1/H-1).

---

## 3. Contexto y Alcance

```
[Admin/Manager] ──JWT+CSRF──▶ performance-evaluation ──▶ /api/v1/performance-evaluation
                                                  ├── N:1 ──▶ employees (employeeId)
                                                  └── N:1 ──▶ users (createdBy/updatedBy)
```

**In-Scope**: CRUD de evaluaciones, filtros por empleado/rango de fechas, paginación, RBAC.
**Out-of-Scope**: periodos formales (trimestres), escalas de competencias, planes de mejora, metas/OKR, retroalimentación 360°, workflow de aprobación.

---

## 4. Restricciones

| ID   | Restricción                                                                                                                                                                        |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C-01 | PostgreSQL + Prisma ORM                                                                                                                                                            |
| C-02 | Express + React + RTK Query                                                                                                                                                        |
| C-03 | `verifyToken` en todo el router                                                                                                                                                    |
| C-04 | Roles: **ADMIN, MANAGER** en todos los endpoints + `canViewPerformanceEvaluations`, `canCreateEvaluatePerformance`, `canEditEvaluatePerformance`, `canDeleteEvaluationPerformance` |
| C-05 | `calification` entero 1..10; `comments` ≤200; `date` ISO                                                                                                                           |
| C-06 | Paginación con `getSafePagination` (cap 100)                                                                                                                                       |

---

## 5. Stack Tecnológico

Express, Prisma (`$queryRaw` listado + `count`), PostgreSQL, Joi, React, RTK Query, React Hook Form + Zod, date-fns, react-i18next, shadcn/ui, TanStack Table.

---

## 6. Arquitectura del Módulo

```
apps/server/src/modules/performanceEvaluation/
├── types.ts
├── dao.ts                                  # listado raw + count, create/patch/delete
├── service.ts                              # paginación, createdBy/updatedBy
├── controller.ts                           # 4 handlers
├── routes.ts                               # 4 rutas + RBAC + Joi
└── schemas/performanceEvaluation.joi.ts

apps/client/src/modules/performanceEvaluation/
├── api/performanceEvaluationApi.js         # 4 endpoints RTK Query (tag 'PerformanceEvaluation')
├── pages/PerformanceEvaluation.jsx
├── components/PerformanceEvaluationDatatable.jsx (+ .ui.test + snapshot),
│             PerformanceEvaluationDialog.jsx, PerformanceEvaluationFiltersForm.jsx
└── utils/schema.js, utils/enums.js, utils/index.js
```

---

## 7. Building Blocks — Server

### Router (routes.ts)

Middleware global: `router.use(verifyToken)`.

| Método | Ruta   | Middlewares                                                                                                                     | Handler                           |
| ------ | ------ | ------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| GET    | `/`    | RBAC `{ADMIN,MANAGER + canViewPerformanceEvaluations}` → `validateQueryParams(performanceEvaluationFiltersSchema)`              | `getAllPerformanceEvaluations`    |
| POST   | `/`    | RBAC `{ADMIN,MANAGER + canCreateEvaluatePerformance}` → `validateSchema(performanceEvaluationCreateSchema)`                     | `createPerformanceEvaluation`     |
| PATCH  | `/:id` | RBAC `{ADMIN,MANAGER + canEditEvaluatePerformance}` → `validatePathParam` → `validateSchema(performanceEvaluationUpdateSchema)` | `patchPerformanceEvaluationById`  |
| DELETE | `/:id` | RBAC `{ADMIN,MANAGER + canDeleteEvaluationPerformance}` → `validatePathParam`                                                   | `deletePerformanceEvaluationById` |

### Controller (controller.ts)

- `getAllPerformanceEvaluations(req.safeQuery)` → `globalResponse(res, 200, evaluations)` (`{ dataList, total }`).
- `createPerformanceEvaluation(req.body, req.userId)` → `201`.
- `patchPerformanceEvaluationById(id, req.body, req.userId)` → `200`.
- `deletePerformanceEvaluationById(id)` → `200`.

### Service (service.ts)

- `getAllPerformanceEvaluations(filters)`: `getSafePagination`, guard `take > 0`, DAO.
- `createPerformanceEvaluation(data, userId)`: `createdOn = new Date()`, `date: new Date(data.date)`, `createdBy = userId`; DAO.
- `patchPerformanceEvaluationById(id, data, userId)`: `updatedOn`, `updatedBy = userId`; DAO.
- `deletePerformanceEvaluationById(id)`: DAO.

### DAO (dao.ts)

- `getAllPerformanceEvaluations`: `$queryRaw` (`pe.*` + `employeeName`, `userPerformanceCreatedName`, `userPerformanceUpdatedName`) con filtros `employeeId`, `startDate`, `endDate`, `ORDER BY date DESC`, `LIMIT/OFFSET`; `count` con `where` separado.
- `createPerformanceEvaluation`: `performanceEvaluation.create` con `connect` a `employee` y `userPerformanceEvaluationCreated`.
- `patchPerformanceEvaluationById`: update parcial; `connect` de employee/updatedBy.
- `deletePerformanceEvaluationById`: delete físico.

### Tipos (types.ts)

`PerformanceEvaluation`, `PerformanceEvaluationListRow`, `PerformanceEvaluationFilters` (usa `startDate`/`endDate`), `CreatePerformanceEvaluationInput`, `UpdatePerformanceEvaluationInput`, `CreatePerformanceEvaluationData`, `UpdatePerformanceEvaluationData`.

### Validación Joi (schemas/performanceEvaluation.joi.ts)

```ts
performanceEvaluationFiltersSchema: employeeId? (int 1..2147483647), fromDate?/toDate? (date allow ''),
                                    limit (1..100), page (1..1000)
performanceEvaluationCreateSchema:  employeeId req, date (iso req), calification (int 1..10 req),
                                    comments? (≤200 allow '')
performanceEvaluationUpdateSchema:  employeeId?, date (iso)?, calification (int 1..10)?,
                                    comments? (≤200 allow ''); SIN .min(1)
```

---

## 8. Building Blocks — Client

### RTK Query (api/performanceEvaluationApi.js)

Tag `PerformanceEvaluation`. Endpoints: `getAllPerformanceEvaluations` (`GET /performance-evaluation` params), `createPerformanceEvaluation` (`POST /performance-evaluation`), `updatePerformanceEvaluationById` (`PATCH /performance-evaluation/:id`), `deletePerformanceEvaluationById` (`DELETE /performance-evaluation/:id`).

### Página y componentes

- **pages/PerformanceEvaluation.jsx**: listado paginado con `useLazyGetAllPerformanceEvaluationsQuery`, `useGetAllEmployeesFiltersQuery`, `useQueryData`/`useLoadingState`, filtros, diálogo y alertas.
- **PerformanceEvaluationDatatable.jsx** (+ snapshot test): tabla con empleado, fecha, calificación, comentarios y usuarios.
- **PerformanceEvaluationDialog.jsx**: formulario (empleado, fecha, calificación, comentarios); `date` se envía como `yyyy-MM-dd` (`format` de date-fns) y `calification` como número.
- **PerformanceEvaluationFiltersForm.jsx**: filtros empleado y rango de fechas.

### Utils

- `schema.js`: `PerformanceEvaluationSchema` Zod (`employeeId` preprocess → int positivo, `date` Date, `calification` preprocess → int 1..10, `comments? ≤200`, `.passthrough()`).
- `enums.js`: `PerformanceEvaluationCalidation` (1..10 con label `01`..`10`; typo en el nombre).
- `index.js`: re-exports.

---

## 9. Modelo de Datos

### `performanceEvaluation` (schema.prisma:751-763)

| Columna        | Tipo      | Constraints / default |
| -------------- | --------- | --------------------- |
| `id`           | Int       | PK autoincrement      |
| `employeeId`   | Int       | FK → employees.id     |
| `date`         | DateTime  | Timestamp(3)          |
| `calification` | Int       | Integer               |
| `comments`     | String?   | VarChar(200)          |
| `createdBy`    | Int       | FK → users.id         |
| `createdOn`    | DateTime  | Timestamp(3)          |
| `updatedBy`    | Int?      | FK → users.id         |
| `updatedOn`    | DateTime? | Timestamp(3)          |

Sin constraints de rango en BD (la calificación 1..10 solo la impone Joi/Zod) ni UNIQUE por empleado/fecha.

### Relaciones

`performanceEvaluation` N:1 `employees` (`performanceEvaluationEmployee`), N:1 `users` (`userPerformanceEvaluationCreated/Updated`).

---

## 10. Contratos de API

Base `/api/v1` · Auth Bearer · CSRF en mutaciones. Roles: ADMIN, MANAGER.

### `GET /performance-evaluation`

Query (whitelist): `employeeId?`, `fromDate?`, `toDate?`, `page?` 1..1000, `limit?` 1..100.
`200` → `{ dataList: [evaluación + employeeName + usuarios], total }` (orden `date DESC`).
**Nota:** los filtros de fecha `fromDate`/`toDate` no llegan al DAO (espera `startDate`/`endDate`), ver H-1.

### `POST /performance-evaluation`

Body `{ employeeId, date (ISO), calification (1..10), comments? }`. `201` → creada · `400` Joi / FK inválida no mapeada · `401` · `403`.

### `PATCH /performance-evaluation/:id`

Path numérico. Body parcial (sin `.min(1)`). `200` → actualizada · `400` · `401` · `403` · `404`/`500` si no existe (P2025 no mapeado).

### `DELETE /performance-evaluation/:id`

`200` → eliminada · `401` · `403` · `404`/`500`.

---

## 11. Validación

### Joi (Server) — `schemas/performanceEvaluation.joi.ts`

Como en §7; `allowUnknown:false`. Filtros usan `fromDate`/`toDate` (mismatch con DAO). Update sin `.min(1)`.

### Zod (Client) — `utils/schema.js`

Calificación entero 1..10 y comentarios ≤200; `date` como Date en el form y `yyyy-MM-dd` en el submit. El diálogo convierte `calification` a número y `date` a string.

**Mismatch conocido (H-1):** el formulario de filtros envía `fromDate`/`toDate` al servidor, que el DAO ignora; el rango de fechas no filtra.

---

## 12. Seguridad

**Limpio (verificado):**

- Auth: `router.use(verifyToken)`.
- Authz: RBAC por endpoint; solo ADMIN/MANAGER; permisos específicos de desempeño; fail-closed.
- `createdBy`/`updatedBy` desde JWT (`req.userId`).
- `$queryRaw` parametrizado (`Prisma.sql`, `Prisma.join`).
- Path param validado (`validatePathParam`).
- Paginación acotada.

**Hallazgos:**

- **[LOW] A01** — bypass admin en `verifyRole.ts` por `isAdmin`/`roleId===1`/`jwtId===1`.
- **[MEDIUM] A04** — rate limiter general no registrado.
- **[LOW] A01** — borrado físico sin auditoría; errores Prisma (P2003/P2025) no mapeados.
- **[LOW] A04** — `GET /` sin filtro efectivo de fechas: permite volcar todo el histórico paginado a un rol con permiso (bajo impacto, solo ADMIN/MANAGER).

---

## 13. Bugs y Deuda Técnica (estado real)

### CRITICAL / HIGH

**H-1 — Filtros de fecha ignorados (`fromDate`/`toDate` vs `startDate`/`endDate`)** `[correctness/invariant]`
`routes.ts` valida `performanceEvaluationFiltersSchema` con `fromDate` y `toDate`, pero `PerformanceEvaluationFilters`/`dao.ts` leen `startDate` y `endDate`. En consecuencia, `GET /performance-evaluation?fromDate=...&toDate=...` devuelve todas las evaluaciones sin filtrar por fecha. Fix: mapear en controller/service (`startDate = fromDate`, `endDate = toDate`) o alinear nombres en Joi, tipos y DAO; añadir test de integración.

### MEDIUM

- **M-1** `[correctness]` — `performanceEvaluationUpdateSchema` sin `.min(1)`: un PATCH `{}` actualiza `updatedOn`/`updatedBy`. Fix: `.min(1)` como en departments/positions.
- **M-2** `[correctness]` — `count` en DAO usa un `where` con lógica redundante/incorrecta para `endDate` (objeto `date` con `...(filters.startDate ? {} : undefined)`); puede derivar del `$queryRaw`. Fix: construir un único `where` Prisma consistente.
- **M-3** `[correctness]` — `patchPerformanceEvaluationById`: `date` no se convierte a `Date` en service (solo en create); si el DAO recibe string funciona por Prisma, pero queda inconsistente. Fix: normalizar `date: new Date(data.date)`.
- **M-4** `[domain:invariant]` — Sin UNIQUE ni validación de duplicado por empleado+fecha; ni rango 1..10 en BD. Fix: CHECK o validación de servicio + criterio de unicidad.
- **M-5** `[domain:audit]` — borrado físico sin trazabilidad y P2025/P2003 no mapeados a 404/409.

### LOW / NIT

- **LOW** — Errores de FK al crear una evaluación con `employeeId` inexistente devuelven 500 en lugar de 400/404.
- **LOW** — `service.ts`: guard `take <= 0` inalcanzable.
- **LOW** — JSDoc de service/controller documenta campos inexistentes (`period`, `rating`, `status DRAFT/SUBMITTED/...`).
- **LOW** — `performanceEvaluationApi.js`: comentarios `// Adjust endpoint URL if needed`.
- **NIT** — `enums.js`: typo `PerformanceEvaluationCalidation` (debería ser `Calification`).
- **NIT** — `PerformanceEvaluationDialog.jsx` sin test de lógica.

### Reglas de negocio (invariantes)

| #   | Regla                             | Cumple?                          |
| --- | --------------------------------- | -------------------------------- |
| R1  | `calification` entero 1..10       | ✅ Joi + Zod; ❌ BD              |
| R2  | `comments` ≤200                   | ✅ Joi + Zod                     |
| R3  | `employeeId` FK real              | ✅ Prisma (error 500 no mapeado) |
| R4  | Rango de fechas filtra el listado | ❌ H-1                           |
| R5  | `createdBy`/`updatedBy` del token | ✅ controller/service            |
| R6  | Mutaciones solo ADMIN/MANAGER     | ✅ RBAC                          |
| R7  | PATCH vacío rechazado             | ❌ sin `.min(1)` (M-1)           |
| R8  | Borrado con trazabilidad          | ❌ delete físico                 |

---

## 14. Cobertura y Tests

- **Server**: sin tests unitarios ni de integración propios de `performanceEvaluation`.
- **Client**: `PerformanceEvaluationDatatable.ui.test.jsx` (+ snapshot). Sin tests de schema/dialog/filtros.
- **E2E**: sin spec propia.

---

## 15. Seguridad y Permisos (detalle)

Permisos seedeados: `canViewPerformanceEvaluations`, `canCreateEvaluatePerformance`, `canEditEvaluatePerformance`, `canDeleteEvaluationPerformance`. Roles admitidos: `ADMIN`, `MANAGER` (USER no). `verifyRole`: ADMIN bypass; no-admin requiere rol + permiso (fail-closed). Sin gating de permisos en frontend.

---

## 16. Glosario

| Término                   | Definición                                                      |
| ------------------------- | --------------------------------------------------------------- |
| **performanceEvaluation** | Evaluación de desempeño de un empleado en una fecha             |
| **calification**          | Puntuación entera 1..10                                         |
| **comments**              | Observaciones (≤200)                                            |
| **fromDate/toDate**       | Parámetros de filtro de fecha enviados por el cliente (ver H-1) |

---

## 17. Apéndices

### Archivos

```
SERVER: types.ts, dao.ts, service.ts, controller.ts, routes.ts,
        schemas/performanceEvaluation.joi.ts
CLIENT: api/performanceEvaluationApi.js (~70), pages/PerformanceEvaluation.jsx,
        PerformanceEvaluationDatatable.jsx (+ .ui.test + snapshot),
        PerformanceEvaluationDialog.jsx, PerformanceEvaluationFiltersForm.jsx,
        utils/schema.js, utils/enums.js, utils/index.js
```

### Middleware Stack (global, app.ts)

`helmet` → `permissions-policy` → `express.urlencoded` → `express.json` → `cookieParser` → `cors` → `telemetry` → `csrfConditional` en `/api/v1` → rutas → 404 → `sentry` → `errorHandler`. Router de performanceEvaluation: `verifyToken` global + RBAC/Joi por ruta.

### Referencias

- `docs/application-context.md` §4, §8
- `apps/server/prisma/schema.prisma:751-763`
- `apps/server/src/modules/employees/`
