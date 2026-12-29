# Módulo: Vacation (Vacaciones) — Server + Client

> Documentación técnica **actualizada** del módulo **Vacation**.
> arc42 / C4 / IEEE 1016 · End-to-end (frontend → backend).
> Backend: `apps/server/src/modules/vacation/` (TypeScript). Client: `apps/client/src/modules/vacation/`.
> **Estado real**: solicitudes, aprobación con trazabilidad, saldo anual y devengo operativos; `createdBy/updatedBy` ya se populan (hallazgo previo resuelto). Última revisión: 2026-12-28.

---

## 1. Metadatos

| Campo            | Valor                                                                         |
| ---------------- | ----------------------------------------------------------------------------- |
| **Módulo**       | `vacation`                                                                    |
| **Estado real**  | Operativo (lifecycle con saldo, aprobación trazable, devengo y balance)       |
| **Path Server**  | `apps/server/src/modules/vacation/` (`.ts`)                                   |
| **Path Client**  | `apps/client/src/modules/vacation/` (`.jsx`, `.js`)                           |
| **Base URL API** | `/api/v1/vacation`                                                            |
| **Mounted at**   | `apps/server/src/routes/v1/index.ts:52` → `router.use('/vacation', vacation)` |

> **Hallazgo previo resuelto**: el bug `HIGH` "`createdBy`/`updatedBy` nunca seteados" ya no aplica. `controller.createVacation` pasa `req.userId` y `service.createVacation` fija `createdBy`; `patchVacationById` fija `updatedBy`. Verificado 2026-12-28.

---

## 2. Introducción y Objetivos

Gestión de **vacaciones** por empleado con rango de fechas, motivo, comentarios, indicador `paid` y estados `PENDING → APPROVED / REJECTED / CANCELLED`, trazabilidad de aprobación (`approvedBy/At`, `rejectedBy/At`) y **saldo anual** (`vacationBalance`: accruado, usado, restante) con **registro de devengo mensual** (`vacationAccrualRecord`). Al aprobar se descuenta saldo; al editar/reabrir se restaura; el listado incluye nombres de empleado y usuarios.

**Funcionalidades previstas:**

- Listado paginado con filtros `employeeId`, `status`, `fromDate`, `toDate`.
- Alta (solo estado `PENDING`), edición parcial con aprobación y ajuste de saldo, borrado.
- Devengo mensual manual (`POST /vacation/accrual`, solo ADMIN).
- Consulta de saldo por empleado/año (`GET /vacation/balance`).
- Acceso de aprobación (`GET /vacation/approval-access`).

**Funcionalidades operativas hoy:** todas las anteriores.

---

## 3. Contexto y Alcance

```
[Admin/Manager/User] ──JWT+CSRF──▶ vacation ──▶ /api/v1/vacation
                                      ├── N:1 ──▶ employees
                                      ├── N:1 ──▶ users (createdBy/updatedBy/approvedBy/rejectedBy)
                                      ├── 1:N ──▶ vacationBalance (por año)
                                      └── 1:N ──▶ vacationAccrualRecord (ledger por periodo)
```

**In-Scope**: CRUD de vacaciones, aprobación/rechazo con trazabilidad y permisos, saldo anual, devengo, RBAC.
**Out-of-Scope**: cálculo de días laborables/hábiles según calendario, integración automática con nómina (payroll lee `paid=false` aprobadas), feriados.

---

## 4. Restricciones

| ID   | Restricción                                                                                                                                                  |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| C-01 | PostgreSQL + Prisma ORM                                                                                                                                      |
| C-02 | Express + React + RTK Query                                                                                                                                  |
| C-03 | `verifyToken` en todo el router                                                                                                                              |
| C-04 | Roles: ADMIN, MANAGER, USER + `canViewVacations`, `canRequestVacation`, `canEditRequestVacation`, `canDeleteVacation`; aprobación exige `canApproveVacation` |
| C-05 | Create solo acepta `status = PENDING`                                                                                                                        |
| C-06 | `startDate <= endDate`; `reason ≤500`, `comments ≤1000`                                                                                                      |
| C-07 | Campos de aprobación nunca vienen del cliente (Joi whitelist + `buildApprovalStamps`)                                                                        |
| C-08 | Aprobar descuenta saldo; dejar de estar aprobada restaura saldo (transacción `FOR UPDATE`)                                                                   |
| C-09 | Devengo: `period` formato `YYYY-MM`, solo ADMIN                                                                                                              |
| C-10 | Paginación con `getSafePagination` (cap 100)                                                                                                                 |

---

## 5. Stack Tecnológico

Express, Prisma (`$queryRaw`, `$transaction`), PostgreSQL, Joi, React, RTK Query, React Hook Form + Zod, date-fns, react-i18next, shadcn/ui.

---

## 6. Arquitectura del Módulo

```
apps/server/src/modules/vacation/
├── types.ts                   # VacationRecord, VacationListItem, inputs, filtros
├── dao.ts                     # listado raw + count, create, updateWithBalance (tx), accrual (tx), balance
├── service.ts                 # paginación, whitelist, approval stamps, devengo, balance
├── controller.ts              # 7 handlers
├── routes.ts                  # 7 rutas + RBAC + requireApprovalPermission + Joi
├── schemas/vacation.joi.ts    # filters, create, update, accrual, balance
├── accrual.ts / accrual.unit.test.ts
├── balance.ts / balance.unit.test.ts
├── vacation.unit.test.ts
└── schemas/vacation.joi.ts

apps/client/src/modules/vacation/
├── api/vacationApi.js         # 7 endpoints RTK Query (tags Vacation, VacationBalance, ApprovalAccess)
├── pages/Vacation.jsx
├── components/VacationDatatable.jsx, VacationDialog.jsx, VacationFiltersForm.jsx
└── utils/schema.js, utils/enums.js
```

---

## 7. Building Blocks — Server

### Router (routes.ts)

Middleware global: `router.use(verifyToken)`.

| Método | Ruta               | Middlewares                                                                                                                                                           | Handler              |
| ------ | ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| GET    | `/`                | RBAC `{ADMIN,MANAGER,USER + canViewVacations}` → `validateQueryParams(vacationFiltersSchema)`                                                                         | `getAllVacation`     |
| POST   | `/`                | RBAC `{ADMIN,MANAGER,USER + canRequestVacation}` → `requireApprovalPermission(canApproveVacation)` → `validateSchema(vacationCreateSchema)`                           | `createVacation`     |
| DELETE | `/:id`             | RBAC `{ADMIN,MANAGER,USER + canDeleteVacation}` → `validatePathParam`                                                                                                 | `deleteVacationById` |
| PATCH  | `/:id`             | RBAC `{ADMIN,MANAGER,USER + canEditRequestVacation}` → `validatePathParam` → `requireApprovalPermission(canApproveVacation)` → `validateSchema(vacationUpdateSchema)` | `patchVacationById`  |
| POST   | `/accrual`         | RBAC `{ADMIN}` → `validateSchema(vacationAccrualSchema)`                                                                                                              | `runAccrual`         |
| GET    | `/balance`         | RBAC `{ADMIN,MANAGER,USER + canViewVacations}` → `validateQueryParams(vacationBalanceQuerySchema)`                                                                    | `getBalance`         |
| GET    | `/approval-access` | (solo `verifyToken`)                                                                                                                                                  | `getApprovalAccess`  |

### Controller (controller.ts)

- `getAllVacation(req.safeQuery)` → `200 { dataList, total }`.
- `createVacation(req.body, req.userId)` → `201`.
- `deleteVacationById(req.params.id)` → `200`.
- `patchVacationById(id, req.body, req.userId)` → `200`.
- `runAccrual(req.body.period, req.userId)` → `200`.
- `getBalance(req.safeQuery)` → `{ employeeId, year, accrued, used, remaining }`.
- `getApprovalAccess()` → `{ canApproveVacation: boolean }` (calculado desde permisos del usuario).

### Service (service.ts)

- `getAllVacation(filters)`: `getSafePagination`, guard `take > 0`, DAO.
- `createVacation(data, userId)`: whitelist explícita (sin spread): `employeeId`, fechas, `status` (PENDING), `reason`, `comments`, `paid`, `createdBy: userId`, `createdOn = new Date()`; DAO.
- `deleteVacationById(id)`: borrado físico (DAO).
- `patchVacationById(id, data, userId)`: whitelist; `buildApprovalStamps(data.status, userId)` (APPROVED → aprobador; REJECTED/CANCELLED → rechazador; PENDING → limpia ambos); `updatedBy: userId`; `updatedOn`; DAO transaccional con saldo.
- `runVacationAccrual(period, userId)`: delegación al DAO.
- `getVacationBalance(employeeId, year)`: devuelve ceros si no existe fila.

### DAO (dao.ts)

- `getAllVacation`: `$queryRaw` con joins a empleado y usuarios (creador/editor/aprobador/rechazador) + filtros; `count`.
- `createVacation`: `vacation.create`.
- `updateVacationWithBalance`: `$transaction` con `SELECT ... FOR UPDATE` sobre la vacación; 404 si no existe; valida `nextEnd >= nextStart`; determina `touchesBalance` (cambia status/employee/fechas); si estaba APPROVED restaura saldo (`balance.ts`); si queda APPROVED descuenta saldo; update final.
- `deleteVacationById`: `vacation.delete`.
- `findApprovedUnpaidVacations`: vacaciones `APPROVED` + `paid=false` solapadas con el periodo (lo usa `payroll`).
- `runVacationAccrual`: `$transaction` (devengo por empleado/periodo, ledger en `vacationAccrualRecord`, unique `(employeeId, period, type)`).
- `getVacationBalance`: lectura de `vacationBalance` por empleado/año.

### Helpers

- `accrual.ts`: cálculo de días de devengo por periodo.
- `balance.ts`: `restoreVacationBalance` / `deductVacationBalance` (dentro de transacción).

### Tipos (types.ts)

`VacationRecord`, `VacationListItem`, `VacationsPage`, `VacationsQuery`, `VacationListFilters`, `VacationCreateData`, `VacationUpdateData`, `VacationInput`.

### Validación Joi (schemas/vacation.joi.ts)

```ts
vacationFiltersSchema: employeeId?, status? (PENDING|APPROVED|REJECTED|CANCELLED allow ''),
                       fromDate?/toDate? (date allow ''), limit (1..100), page (1..1000)
vacationCreateSchema:  employeeId req, startDate req, endDate >= startDate req,
                       status (solo PENDING, default PENDING), reason? (≤500),
                       comments? (≤1000), paid (default true)
vacationUpdateSchema:  parcial (employeeId?, fechas?, status? 4 estados, reason?, comments?, paid?)
                       + custom: endDate >= startDate si ambos
vacationAccrualSchema: period /^\d{4}-(0[1-9]|1[0-2])$/ req
vacationBalanceQuerySchema: employeeId req, year (2000..2100) req
```

---

## 8. Building Blocks — Client

### RTK Query (api/vacationApi.js)

Tags `Vacation`, `VacationBalance`, `ApprovalAccess`. Endpoints: `getAllVacations` (`GET /vacation`), `getVacationBalance` (`GET /vacation/balance`), `getApprovalAccess` (`GET /vacation/approval-access`), `createVacation` (`POST /vacation`), `updateVacationById` (`PATCH /vacation/:id`), `deleteVacationById` (`DELETE /vacation/:id`), `runVacationAccrual` (`POST /vacation/accrual`). (La API es consumida también por `permission` para `useGetApprovalAccessQuery`.)

### Página y componentes

- **pages/Vacation.jsx**: listado paginado, filtros, diálogo, alertas; carga `useGetAllEmployeesFiltersQuery` y `useGetApprovalAccessQuery`; pasa `canApprove` al datatable/diálogo.
- **VacationDatatable.jsx** (+ snapshot): tabla con acciones de aprobar/rechazar según `canApprove`.
- **VacationDialog.jsx**: formulario con empleado, fechas, motivo, comentarios, `paid`, estado/comentarios de aprobación.
- **VacationFiltersForm.jsx**: filtros empleado, estado, rango de fechas.

### Utils

- `schema.js`: `VacationSchema` Zod (`employeeId` numérico, `startDate`/`endDate` Date, `status` enum default PENDING, `reason? ≤500`, `comments? ≤1000`, `paid` default true, refine `endDate >= startDate`).
- `enums.js`: `VACATION_STATUS = ['PENDING','APPROVED','REJECTED','CANCELLED']`.

---

## 9. Modelo de Datos

### `vacation` (schema.prisma:766-788)

| Columna      | Tipo           | Constraints / default |
| ------------ | -------------- | --------------------- |
| `id`         | Int            | PK autoincrement      |
| `employeeId` | Int            | FK → employees.id     |
| `startDate`  | DateTime       | Timestamp(3)          |
| `endDate`    | DateTime       | Timestamp(3)          |
| `status`     | vacationStatus | default `PENDING`     |
| `reason`     | String?        | VarChar(500)          |
| `comments`   | String?        | VarChar(1000)         |
| `paid`       | Boolean        | default `true`        |
| `createdBy`  | Int            | FK → users.id         |
| `createdOn`  | DateTime       | Timestamp(3)          |
| `updatedBy`  | Int?           | FK → users.id         |
| `updatedOn`  | DateTime?      | Timestamp(3)          |
| `approvedBy` | Int?           | FK → users.id         |
| `approvedAt` | DateTime?      | Timestamp(3)          |
| `rejectedBy` | Int?           | FK → users.id         |
| `rejectedAt` | DateTime?      | Timestamp(3)          |

### `vacationBalance` (schema.prisma:812-824)

`id`, `employeeId` FK, `year` Int, `accrued` Decimal(5,2), `used` Decimal(5,2), `remaining` Decimal(5,2), `createdOn`, `updatedOn`; `@@unique([employeeId, year])`.

### `vacationAccrualRecord` (schema.prisma:827-839)

`id`, `employeeId` FK, `period` VarChar(7), `days` Decimal(5,2), `type` default `ACCRUAL`, `createdOn`, `createdBy` FK; `@@unique([employeeId, period, type])`.

### `enum vacationStatus` (schema.prisma:804-809)

`PENDING`, `APPROVED`, `REJECTED`, `CANCELLED`.

### Relaciones

`vacation` N:1 `employees` (`vacationEmployee`), N:1 `users` en 4 relaciones (`userVacationCreated/Updated/Approved/Rejected`). `vacationBalance` y `vacationAccrualRecord` N:1 `employees` y (accrual) `users`.

---

## 10. Contratos de API

Base `/api/v1` · Auth Bearer · CSRF en mutaciones.

### `GET /vacation`

Query (whitelist): `employeeId?`, `status?`, `fromDate?`/`toDate?` (date), `page?` 1..1000, `limit?` 1..100.
`200` → `{ dataList: [vacación + nombres de empleado/usuarios], total }`.

### `POST /vacation`

Body `{ employeeId, startDate, endDate >= startDate, status? (solo PENDING), reason?, comments?, paid? }`. `201` → creada · `400` · `401` · `403` (incluye `canApproveVacation` si intenta crear aprobada) · `404`.

### `PATCH /vacation/:id`

Path numérico. Body parcial. Aprobar/rechazar exige `canApproveVacation` (`requireApprovalPermission`); ajusta saldo. `200` → actualizada · `400` (fechas/saldo insuficiente) · `403` · `404`.

### `DELETE /vacation/:id`

`200` → eliminada · `401` · `403` · `404`.

### `POST /vacation/accrual`

Solo ADMIN. Body `{ period: 'YYYY-MM' }`. `200` → resultado del devengo · `400` · `401` · `403`.

### `GET /vacation/balance?employeeId=&year=`

Query validada (`employeeId` req, `year` 2000..2100). `200` → `{ employeeId, year, accrued, used, remaining }` (ceros si no existe).

### `GET /vacation/approval-access`

Cualquier autenticado. `200` → indicador de permiso de aprobación para el usuario.

---

## 11. Validación

### Joi (Server) — `schemas/vacation.joi.ts`

Como en §7; `allowUnknown:false`. `create` solo admite `PENDING`; `update` admite los 4 estados y valida fechas con custom; `requireApprovalPermission` interviene si el body pide `APPROVED`/`REJECTED`.

### Zod (Client) — `utils/schema.js`

`VacationSchema` (ver §8): fechas Date, refine `endDate >= startDate`, `paid` default true; `.passthrough()`? (según implementación; los campos de aprobación se gestionan en el diálogo).

**Mismatch conocido:** el cliente envía `startDate`/`endDate` como `Date`; Joi los valida como fecha/ISO. La aprobación depende de `useGetApprovalAccessQuery` (UI) más el middleware server-side.

---

## 12. Seguridad

**Limpio (verificado):**

- Auth: `router.use(verifyToken)`.
- Authz: RBAC por endpoint; aprobación/rechazo requiere además `canApproveVacation` (`requireApprovalPermission`, solo si el body transiciona a APPROVED/REJECTED); ADMIN bypass; fail-closed.
- Trazabilidad no forjable: `approvedBy/At`, `rejectedBy/At`, `createdBy/updatedBy` se derivan del JWT y `buildApprovalStamps`; Joi rechaza campos de aprobación del cliente.
- Saldo atómico: `SELECT ... FOR UPDATE` + transacción; evita doble descuento y saldo negativo.
- Devengo restringido a ADMIN.
- Path param validado (`validatePathParam`).
- Paginación acotada.
- SQL crudo del listado parametrizado.

**Hallazgos:**

- **[LOW] A01** — bypass admin en `verifyRole.ts`/`requireApprovalPermission.ts` por `isAdmin`/`roleId===1`/`jwtId===1`.
- **[MEDIUM] A04** — rate limiter general no registrado.
- **[LOW] A01** — borrado físico sin auditoría; borrar una vacación APPROVED no restaura el saldo descontado (ver M-1).
- **[LOW] A04** — `GET /approval-access` sin permiso específico (solo autenticado), expone un booleano del usuario actual (bajo riesgo).

---

## 13. Bugs y Deuda Técnica (estado real)

### CRITICAL / HIGH

Ninguno identificado.

### MEDIUM

- **M-1** `[domain:invariant]` — `deleteVacationById` ejecuta `prisma.vacation.delete` sin transacción ni restauración de saldo: borrar una vacación `APPROVED` deja el saldo descontado. Fix: borrar en transacción restaurando saldo si estaba aprobada.
- **M-2** `[domain:invariant]` — `createVacationSchema` acepta `status` `PENDING` únicamente, pero `requireApprovalPermission` se ejecuta antes de `validateSchema`; con el schema actual no hay transición en create (defensivo, sin impacto).
- **M-3** `[correctness]` — `patchVacationById`: si solo cambian `reason`/`comments`/`paid`, `touchesBalance` es false y no valida fechas; correcto; pero cambiar `paid` de una vacación APPROVED no ajusta nómina ya calculada (no hay recálculo).
- **M-4** `[design]` — Sin UNIQUE/anti-solapamiento: dos solicitudes del mismo empleado pueden solaparse en fechas, descontando saldo dos veces.
- **M-5** `[domain:audit]` — sin historial de transiciones; solo estado actual + sellos de aprobación/rechazo.

### LOW / NIT

- **LOW** — `vacationFiltersSchema`: `fromDate`/`toDate` sin validación cruzada; el DAO aplica rango sobre qué campo (verificar `startDate`).
- **LOW** — `vacation.service.ts`: JSDoc de create menciona tipos `ANNUAL, SICK, PERSONAL, UNPAID` que no existen en el modelo.
- **LOW** — `getApprovalAccess` sin `validate` (sin parámetros).
- **LOW** — `balance` devuelve ceros si no hay fila (no crea registro); aceptable pero silencioso.
- **NIT** — `vacationApi.js`: comentario `// Check endpoint if different` en endpoint principal.
- **NIT** — `schemas/vacation.joi.ts`: sin validador `comments`/`reason` trim.

### Reglas de negocio (invariantes)

| #   | Regla                                                       | Cumple?                                          |
| --- | ----------------------------------------------------------- | ------------------------------------------------ |
| R1  | Create solo estado PENDING                                  | ✅ Joi                                           |
| R2  | `startDate <= endDate`                                      | ✅ Joi create/update + DAO update                |
| R3  | Campos de aprobación calculados server-side                 | ✅ `buildApprovalStamps` + whitelist             |
| R4  | Aprobar/rechazar exige `canApproveVacation`                 | ✅ `requireApprovalPermission`                   |
| R5  | Aprobar descuenta saldo (sin negativo)                      | ✅ `updateVacationWithBalance` (tx + FOR UPDATE) |
| R6  | Dejar de estar APPROVED restaura saldo                      | ✅ DAO                                           |
| R7  | `createdBy`/`updatedBy` desde token                         | ✅ controller/service (hallazgo previo resuelto) |
| R8  | Devengo solo ADMIN y periodo válido                         | ✅ RBAC + Joi `YYYY-MM`                          |
| R9  | Saldo consultable por empleado/año                          | ✅ `GET /vacation/balance`                       |
| R10 | Vacaciones no remuneradas aprobadas se descuentan en nómina | ✅ `findApprovedUnpaidVacations` (payroll)       |
| R11 | Sin solapamientos por empleado                              | ❌ no validado (M-4)                             |
| R12 | Borrar aprobada restaura saldo                              | ❌ (M-1)                                         |
| R13 | Borrado con trazabilidad                                    | ❌ delete físico                                 |

---

## 14. Cobertura y Tests

- **Server**: `accrual.unit.test.ts`, `balance.unit.test.ts`, `vacation.unit.test.ts`; integración `tests/integration/vacation/vacation-approval-balance.integration.test.ts`, `vacation-gaps.integration.test.ts`; `tests/integration/authorization/` (aprobación).
- **Client**: `VacationDatatable.ui.test.jsx` (+ snapshot), `VacationDialog.ui.test.jsx`, `utils/schema.unit.test.js`.
- **E2E**: sin spec propia.

---

## 15. Seguridad y Permisos (detalle)

Permisos seedeados: `canViewVacations`, `canRequestVacation`, `canEditRequestVacation`, `canDeleteVacation`, `canApproveVacation`. Roles: `ADMIN`, `MANAGER`, `USER`. El devengo (`POST /vacation/accrual`) es solo `ADMIN`. Aprobar/rechazar exige `canApproveVacation` vía `requireApprovalPermission` (ADMIN bypass; fail-closed); `GET /approval-access` informa al cliente si puede aprobar (usado por `vacation` y `permission`).

---

## 16. Glosario

| Término                   | Definición                                                  |
| ------------------------- | ----------------------------------------------------------- |
| **vacation**              | Solicitud de vacaciones con rango y estado                  |
| **vacationBalance**       | Saldo anual por empleado (`accrued`, `used`, `remaining`)   |
| **vacationAccrualRecord** | Ledger de devengo por periodo (`YYYY-MM`)                   |
| **Aproval stamps**        | `approvedBy/At` o `rejectedBy/At` calculados por el service |
| **paid**                  | `false` = no remunerada; se descuenta en nómina             |
| **accrual**               | Devengo mensual manual de días (solo ADMIN)                 |

---

## 17. Apéndices

### Archivos (LOC)

```
SERVER: types.ts, dao.ts, service.ts, controller.ts, routes.ts,
        schemas/vacation.joi.ts, accrual.ts (+ test), balance.ts (+ test),
        vacation.unit.test.ts
CLIENT: api/vacationApi.js, pages/Vacation.jsx,
        VacationDatatable.jsx, VacationDialog.jsx, VacationFiltersForm.jsx,
        utils/schema.js, utils/enums.js
```

### Middleware Stack (global, app.ts)

`helmet` → `permissions-policy` → `express.urlencoded` → `express.json` → `cookieParser` → `cors` → `telemetry` → `csrfConditional` en `/api/v1` → rutas → 404 → `sentry` → `errorHandler`. Router de vacation: `verifyToken` global + RBAC/`requireApprovalPermission`/Joi por ruta.

### Referencias

- `docs/application-context.md` §4, §8
- `apps/server/prisma/schema.prisma:766-839`
- `apps/server/src/utils/approval/approval-stamps.ts`, `apps/server/src/middleware/requireApprovalPermission.ts`
- `apps/server/src/modules/payroll/` (descuento de no remuneradas)
- `docs/modules/permission.md` (módulo hermano con el mismo patrón de aprobación)
