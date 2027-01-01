# Módulo: Permission (Permisos laborales de empleados) — Server + Client

> Documentación técnica **actualizada** del módulo **Permission**.
> arc42 / C4 / IEEE 1016 · End-to-end (frontend → backend).
> Backend: `apps/server/src/modules/permission/` (TypeScript). Client: `apps/client/src/modules/permission/`.
> **Estado real**: CRUD operativo con aprobación trazable; filtros de fecha con semántica confusa (ver §13). Última revisión: 2026-12-28.

---

## 1. Metadatos

| Campo            | Valor                                                                             |
| ---------------- | --------------------------------------------------------------------------------- |
| **Módulo**       | `permission` (permisos laborales; **no** es el RBAC `permissions`)                |
| **Estado real**  | CRUD + flujo de aprobación operativo; deuda en filtros y borrado duro             |
| **Path Server**  | `apps/server/src/modules/permission/` (`.ts`)                                     |
| **Path Client**  | `apps/client/src/modules/permission/` (`.jsx`, `.js`)                             |
| **Base URL API** | `/api/v1/permission`                                                              |
| **Mounted at**   | `apps/server/src/routes/v1/index.ts:54` → `router.use('/permission', permission)` |

---

## 2. Introducción y Objetivos

Gestión de **permisos laborales** de empleados: licencias (`SICK`, `PERSONAL`, `MATERNITY`, `PATERNITY`, `OTHER`) con rango de fechas, motivo, comentarios, indicador `paid` (sin goce descuenta nómina) y flujo `PENDING → APPROVED / REJECTED / CANCELLED` con trazabilidad de aprobación.

**Funcionalidades previstas:**

- Listado paginado con filtros por empleado, tipo, estado y rango de fechas.
- Alta, edición parcial y borrado.
- Trazabilidad de aprobación: `approvedBy/approvedAt` y `rejectedBy/rejectedAt` asignados por el servidor.
- Gate de aprobación (`canApprovePermission`) solo cuando se solicita transición a `APPROVED`/`REJECTED`.
- Integración con nómina: permisos `paid: false` se descuentan (`payroll/leave-deduction.ts`).

**Funcionalidades operativas hoy:** las anteriores, con filtros de fecha aplicados sobre `createdOn` (no `startDate`) y borrado hard.

---

## 3. Contexto y Alcance

```
[Admin/Manager/User] ──JWT+CSRF──▶ permission ──▶ /api/v1/permission
                                         ├── N:1 ──▶ employees (employeeId)
                                         ├── N:1 ──▶ users (created/updated/approved/rejected)
                                         └── 1:N ──▶ payroll (descuento paid=false)
```

**In-Scope**: CRUD de permisos laborales, estado y trazabilidad de aprobación, filtros, paginación, RBAC.
**Out-of-Scope**: cálculo de nómina (vive en `payroll`), calendario de ausencias, notificaciones, soft-delete.

---

## 4. Restricciones

| ID   | Restricción                                                            |
| ---- | ---------------------------------------------------------------------- |
| C-01 | PostgreSQL + Prisma ORM                                                |
| C-02 | Express + React + RTK Query                                            |
| C-03 | `verifyToken` en todo el router                                        |
| C-04 | Roles permitidos: ADMIN, MANAGER, USER + permisos `can*Permission`     |
| C-05 | `approvedBy/approvedAt/rejectedBy/rejectedAt` nunca vienen del cliente |
| C-06 | `startDate <= endDate` (Joi `min(ref startDate)`)                      |
| C-07 | `reason` 1..500, `comments` 1..1000 (Joi)                              |
| C-08 | Paginación con `getSafePagination` (cap 100)                           |

---

## 5. Stack Tecnológico

Express, Prisma (`$queryRaw` para listado), PostgreSQL, Joi, React, RTK Query, React Hook Form + Zod, date-fns, react-i18next, shadcn/ui.

---

## 6. Arquitectura del Módulo

```
apps/server/src/modules/permission/
├── types.ts                     # EmployeePermission, PermissionStatus, inputs, filtros
├── dao.ts                       # $queryRaw getAllPermissions + count; create/update/delete
├── service.ts                   # paginación, whitelist, timestamps, buildApprovalStamps
├── controller.ts                # 4 handlers
├── routes.ts                    # 4 rutas + RBAC + requireApprovalPermission + OpenAPI inline
└── schemas/permission.joi.ts    # filters, create, update

apps/client/src/modules/permission/
├── api/permissionApi.js         # 4 endpoints RTK Query, tag 'Permission'
├── pages/Permission.jsx         # estado, handlers, layout (366 LOC)
├── components/
│   ├── PermissionDatatable.jsx
│   ├── PermissionDialog.jsx     # 712 LOC (alta/edición/aprobación)
│   └── PermissionFiltersForm.jsx
└── utils/enums.js, utils/schema.js
```

---

## 7. Building Blocks — Server

### Router (routes.ts)

Middleware global: `router.use(verifyToken)`.

| Método | Ruta   | Middlewares (orden)                                                                                                                    | Handler                |
| ------ | ------ | -------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| GET    | `/`    | `checkRoleAuthOrPermisssion{ADMIN,MANAGER,USER + canViewPermission}` → `validateQueryParams(filters)`                                  | `getAllPermissions`    |
| POST   | `/`    | `checkRoleAuthOrPermisssion{... + canCreatePermission}` → `requireApprovalPermission(canApprovePermission)` → `validateSchema(create)` | `createPermission`     |
| PATCH  | `/:id` | `checkRoleAuthOrPermisssion{... + canEditPermission}` → `validatePathParam` → `requireApprovalPermission` → `validateSchema(update)`   | `patchPermissionById`  |
| DELETE | `/:id` | `checkRoleAuthOrPermisssion{... + canDeletePermission}` → `validatePathParam`                                                          | `deletePermissionById` |

### Controller (controller.ts)

- `getAllPermissions(req.safeQuery)` → `200` con `{ dataList, total }`.
- `createPermission(req.body, req.userId)` → `201` con el registro (include `employee`).
- `patchPermissionById(id, req.body, req.userId)` → `200`.
- `deletePermissionById(id)` → `200 { message, permission }`.

### Service (service.ts)

- `getAllPermissions(filters)`: `getSafePagination` (default 20, cap 100), guard `take > 0`, delega al DAO.
- `createPermission(data, userId)`: whitelist explícita (sin spread); normaliza `employeeId`/fechas; `createdOn = new Date()`, `createdBy = userId`; añade `buildApprovalStamps(status, userId)` (APPROVED → aprobador; REJECTED/CANCELLED → rechazador; PENDING → limpia ambos).
- `updatePermissionById(id, data, userId)`: whitelist; `updatedOn = new Date()`, `updatedBy = userId`, `buildApprovalStamps`.
- `deletePermissionById(id)`: borrado duro.

### DAO (dao.ts)

- `getAllPermissions(filters, take, skip)`: `$queryRaw` con joins a `employees` y 4 alias de `users` (created/updated/approved/rejected); filtros `employeeId`, `fromDate`/`toDate` sobre `createdOn`, `status = ::permissionStatus`, `type ILIKE`; `ORDER BY createdOn DESC`; `count` separado con Prisma `where` (mismos filtros, `type contains mode insensitive`).
- `createPermission`: `prisma.permission.create` por FK escalares (`unchecked`), defaults `paid: true` y `status: PENDING`.
- `updatePermissionById`: update parcial con `where: { id: id as number }`.
- `deletePermissionById`: `prisma.permission.delete`.

### Tipos (types.ts)

`EmployeePermission`, `PermissionStatus` (enum Prisma), `EmployeePermissionListRow` (fila + nombres), `CreateEmployeePermissionInput`, `UpdateEmployeePermissionInput`, `EmployeePermissionFilters`, `EmployeePermissionDaoFilters`, `CreateEmployeePermissionData`, `UpdateEmployeePermissionData`, `EmployeePermissionServiceResult`.

### Validación Joi (schemas/permission.joi.ts)

```ts
permissionFiltersSchema: employeeId (int opt), type (enum opt allow ''), status (enum opt),
                         fromDate/toDate (iso opt, toDate >= fromDate), page (1..1000), limit (1..100)
permissionCreateSchema:  employeeId req, type req, startDate req, endDate req >= startDate,
                         reason (1..500 req), status (PENDING|APPROVED|REJECTED, default PENDING),
                         comments (<=1000 opt), paid (bool opt)
permissionUpdateSchema:  todos opcionales; status incluye CANCELLED; sin campos de aprobación
```

---

## 8. Building Blocks — Client

### RTK Query (api/permissionApi.js)

Endpoints: `getAllPermissions` (`GET /permission`, provides `Permission`), `createPermission` (`POST /permission`), `updatePermissionById` (`PATCH /permission/:id`), `deletePermissionById` (`DELETE /permission/:id`); invalidan `Permission`. Base `axiosPrivateBaseQuery` (Bearer + CSRF + refresh en 401).

### Página (pages/Permission.jsx)

Estado: `selectedRow`, `openDialog`, `actionDialog`, `alertProps`, `openAlertDialog`, `pagination`, `filters`. `useLazyGetAllPermissionsQuery` (mayormente servido por el flujo combinado), `useCreatePermissionMutation`, `useUpdatePermissionByIdMutation`, `useDeletePermissionByIdMutation`; consulta `useGetApprovalAccessQuery` (de `vacationApi`) y `useGetAllEmployeesFiltersQuery` (de `employeesApi`). Factories `makeFilterHandlers`, `buildSuccessAlertProps`, `buildErrorAlertProps`, `makeSaveHandler`, `makeDialogHandlers`, `buildDeletedAlertProps`.

### Componentes

- **PermissionDatatable.jsx**: tabla paginada por `totalRows`, row-click → edición.
- **PermissionDialog.jsx** (712 LOC): formulario de alta/edición con empleado, tipo, fechas, motivo, `paid`, estado y comentarios; acción de aprobar/rechazar habilitada según `useGetApprovalAccessQuery`.
- **PermissionFiltersForm.jsx**: filtros `employeeId`, `type`, `status`, `fromDate`, `toDate`; botones buscar/limpiar.

### Utils

- `enums.js`: `PERMISSION_TYPES` (`SICK`,`PERSONAL`,`MATERNITY`,`PATERNITY`,`OTHER`), `PERMISSION_STATUS` (`PENDING`,`APPROVED`,`REJECTED`,`CANCELLED`).
- `schema.js`: `PermissionSchema` Zod (`employeeId` preprocess → number positivo, `type`, `startDate`/`endDate` Date, `reason` 1..500, `status` default PENDING, `comments` ≤1000, `paid` default true, `.passthrough()`).

---

## 9. Modelo de Datos

### `permission` (schema.prisma:843-867)

| Columna      | Tipo             | Constraints / default |
| ------------ | ---------------- | --------------------- |
| `id`         | Int              | PK autoincrement      |
| `employeeId` | Int              | FK → employees.id     |
| `type`       | String           | VarChar(100)          |
| `startDate`  | DateTime         | Timestamp(3)          |
| `endDate`    | DateTime         | Timestamp(3)          |
| `status`     | permissionStatus | default `PENDING`     |
| `reason`     | String?          | VarChar(500)          |
| `comments`   | String?          | VarChar(1000)         |
| `paid`       | Boolean          | default `true`        |
| `createdOn`  | DateTime         | Timestamp(3)          |
| `createdBy`  | Int              | FK → users.id         |
| `updatedOn`  | DateTime?        | Timestamp(3)          |
| `updatedBy`  | Int?             | FK → users.id         |
| `approvedBy` | Int?             | FK → users.id         |
| `approvedAt` | DateTime?        | Timestamp(3)          |
| `rejectedBy` | Int?             | FK → users.id         |
| `rejectedAt` | DateTime?        | Timestamp(3)          |

### `permissionStatus` (schema.prisma:868-873)

Enum: `PENDING`, `APPROVED`, `REJECTED`, `CANCELLED`.

### Relaciones

`employees ──1:N── permission` (`permissionEmployee`); `users ──1:N── permission` en cuatro relaciones (`userPermissionCreated/Updated/Approved/Rejected`). Sin índices adicionales, sin `deletedAt`, sin `updatedOn` obligatorio.

---

## 10. Contratos de API

Base: `/api/v1` · Auth: `Authorization: Bearer <jwt>` · Mutaciones requieren `CSRF-Token`.

### `GET /permission`

Query (whitelist): `employeeId?`, `type?` (enum o `''`), `status?` (enum), `fromDate?`/`toDate?` (ISO, `toDate >= fromDate`), `page?` 1..1000, `limit?` 1..100 (default 20).
`200` → `{ dataList: [permission + employeeName + user*Name…], total }` · `400` · `401` · `403`.

### `POST /permission`

Body: `{ employeeId, type, startDate, endDate, reason, status?: PENDING|APPROVED|REJECTED (default PENDING), comments?, paid? }`.
`201` → registro creado con `employee { id, name, lastName }` · `400` · `401` · `403` (incluye falta de `canApprovePermission` si status es APPROVED/REJECTED).

### `PATCH /permission/:id`

Path `id` numérico. Body parcial (mismos campos; `status` admite `CANCELLED`; sin campos de aprobación).
`200` → registro actualizado · `400` · `401` · `403` · `404`/`204` según `errorHandler` (P2025 → 204).

### `DELETE /permission/:id`

Path `id` numérico. `200` → `{ message: 'Permission deleted successfully', permission }` · `401` · `403` · `404`.

---

## 11. Validación

### Joi (Server) — `schemas/permission.joi.ts`

Filtros, create y update como en §7. `validateSchema`/`validateQueryParams` con `allowUnknown:false` (whitelist estricta): cualquier campo de aprobación enviado por el cliente → `400`.

### Zod (Client) — `utils/schema.js`

`PermissionSchema` (ver §8): `startDate`/`endDate` como `z.date()`, por lo que el formulario debe entregar objetos `Date`; `.passthrough()` permite campos extra.

**Mismatches conocidos:**

- El filtro documenta `fromDate`/`toDate` como "por fecha de inicio" pero el DAO filtra por `createdOn` (ver §13 M-1).
- Joi `type` es enum cerrado; BD `type` es texto libre — el valor real está restringido solo por Joi/Zod.

---

## 12. Seguridad

**Limpio (verificado):**

- Auth: `router.use(verifyToken)`.
- Authz: `checkRoleAuthOrPermisssion` por endpoint con permiso específico; ADMIN bypass.
- Aprobación: `requireApprovalPermission(canApprovePermission)` solo se activa si el body pide `APPROVED`/`REJECTED`; fail-closed (403 si no puede resolver usuario).
- Escritura: whitelist explícita en service; `createdBy/updatedBy` desde JWT; campos de aprobación calculados con `buildApprovalStamps` (cliente no puede fijarlos).
- SQL: `$queryRaw` con `Prisma.sql` parametrizado (sin interpolación de strings).
- Path param validado (`validatePathParam`).
- Paginación acotada (`getSafePagination`).

**Hallazgos:**

- **[LOW] A01** — `verifyRole.ts` / `requireApprovalPermission.ts`: bypass admin por `isAdmin`, `roleId === 1` y `jwtId === 1` además de `roles.code === 'C01'`. Fix: usar solo el código de rol / `isAdmin` gestionado.
- **[LOW] A04** — `DELETE` hard delete sin auditoría de quién borra.
- **[LOW] A03** — `updatePermissionById`: cast `id as number` sin validación explícita de entero (la ruta usa `validatePathParam`, que ya valida el formato).
- **[MEDIUM] A04** — Rate limiter general no registrado.

---

## 13. Bugs y Deuda Técnica (estado real)

### CRITICAL (bloqueantes)

Ninguno identificado.

### HIGH

Ninguno identificado.

### MEDIUM

- **M-1** `[correctness]` — Filtros `fromDate`/`toDate` documentados como "start date" (JSDoc/OpenAPI) pero el DAO filtra `pe."createdOn"` y el `count` también `createdOn`. Un permiso con `startDate` dentro del rango pero creado antes no aparece. Fix: filtrar por `startDate` (o actualizar contrato si es intencional).
- **M-2** `[correctness]` — `permissionUpdateSchema`: `endDate: Joi.date().iso().min(Joi.ref('startDate'))` falla si `startDate` no viene en el PATCH (ref a campo ausente → validación inválida). Mismo patrón en filtros `toDate.min(fromDate)` si falta `fromDate`. Fix: validar el rango solo cuando ambos campos están presentes (service/custom validator).
- **M-3** `[domain:invariant]` — `CANCELLED` se permite en update pero `buildApprovalStamps` lo mapea a `rejectedBy/rejectedAt` (un permiso cancelado queda con trazabilidad de rechazo). Fix: política explícita para `CANCELLED` (p. ej. sin tocar aprobación o campo `cancelledBy`).
- **M-4** `[correctness]` — `getAllPermissions`: la paginación SQL y el `count` usan filtros duplicados implementados por separado (riesgo de drift si cambia uno; hoy coherentes). Fix: compartir builder de filtros.
- **M-5** `[domain:audit]` — `DELETE` es hard delete (`prisma.permission.delete`), sin `deletedAt` ni log de auditoría.

### LOW / NIT

- **LOW** — `service.ts`: `if (!take || take <= 0) throw` inalcanzable (getSafePagination siempre ≥1) y mapearía a 500.
- **LOW** — `dao.ts`: cast `where: { id: id as number }` heredado de la migración; `validatePathParam` ya asegura entero en HTTP, pero el DAO queda débil acoplado al tipo.
- **LOW** — `PATCH`/`DELETE` con id inexistente dependen de `errorHandler` (`P2025 → 204`); una actualización de un permiso borrado devuelve success vacío.
- **NIT** — Comentarios de JSDoc mencionan `status` (PENDING/APPROVED/REJECTED) sin `CANCELLED` en varios sitios.
- **NIT** — `type` libre en BD; los enums solo viven en Joi/Zod.
- **NIT** — Cliente: `PermissionDialog.jsx` con 712 LOC contiene lógica de aprobación + formulario; candidato a extracción.

### Reglas de negocio (invariantes)

| #   | Regla                                                        | Cumple?                                |
| --- | ------------------------------------------------------------ | -------------------------------------- |
| R1  | `startDate <= endDate`                                       | ✅ Joi create; ⚠️ update con ref (M-2) |
| R2  | `createdBy` = usuario del token                              | ✅ service                             |
| R3  | `updatedBy` = usuario del token                              | ✅ service                             |
| R4  | Campos de aprobación nunca vienen del cliente                | ✅ Joi whitelist + service             |
| R5  | APPROVED escribe `approvedBy/approvedAt` y limpia rechazo    | ✅ `buildApprovalStamps`               |
| R6  | REJECTED escribe `rejectedBy/rejectedAt` y limpia aprobación | ✅ `buildApprovalStamps`               |
| R7  | Aprobar/rechazar requiere `canApprovePermission`             | ✅ `requireApprovalPermission`         |
| R8  | `paid: false` descuenta en nómina                            | ✅ `payroll/leave-deduction.ts`        |
| R9  | `employeeId` es FK real                                      | ✅ Prisma                              |
| R10 | Borrado deja trazabilidad                                    | ❌ hard delete (M-5)                   |

---

## 14. Cobertura y Tests

- **Server**: `apps/server/src/modules/permission/permission.unit.test.ts` (171 LOC). Tests de integración en `tests/integration/security-functional/` (matriz de autorización) y `tests/integration/authorization/` (relevantes a permisos RBAC, no a este módulo).
- **Client**: `PermissionDatatable.ui.test.jsx` (+ snapshot), `PermissionDialog.ui.test.jsx`, `utils/schema.unit.test.js`.
- **E2E**: sin spec propia.

---

## 15. Seguridad y Permisos (detalle)

Permisos seedeados: `canViewPermission`, `canCreatePermission`, `canEditPermission`, `canDeletePermission`, `canApprovePermission` (`prisma/seed.ts:89-95`). Roles permitidos en los 4 endpoints: `ADMIN`, `MANAGER`, `USER`. La aprobación (`APPROVED`/`REJECTED`) exige además `canApprovePermission` vía `requireApprovalPermission` (ADMIN bypass; fail-closed si no se resuelve el usuario). El cliente consulta `useGetApprovalAccessQuery` para mostrar/ocultar acciones de aprobación.

---

## 16. Glosario

| Término             | Definición                                                                                 |
| ------------------- | ------------------------------------------------------------------------------------------ |
| **Permiso laboral** | Ausencia/licencia de un empleado (`permission`), distinta del permiso RBAC (`permissions`) |
| **paid**            | `false` = sin goce; se descuenta en nómina                                                 |
| **Approval stamp**  | Par `approvedBy/approvedAt` o `rejectedBy/rejectedAt` calculado por el service             |
| **PENDING**         | Estado inicial por defecto                                                                 |
| **CANCELLED**       | Estado admitido solo en update (no en create)                                              |

---

## 17. Apéndices

### Archivos (LOC)

```
SERVER: types.ts (110), dao.ts (205), service.ts (132), controller.ts (97),
        routes.ts (362), schemas/permission.joi.ts (49), permission.unit.test.ts (171)
CLIENT: api/permissionApi.js (60), pages/Permission.jsx (366),
        PermissionDatatable.jsx (174), PermissionDialog.jsx (712),
        PermissionFiltersForm.jsx (321), utils/enums.js (14), utils/schema.js (59)
```

### Middleware Stack (global, app.ts)

`helmet` → `permissions-policy` → `express.urlencoded` → `express.json` → `cookieParser` → `cors` → `telemetry` → `csrfConditional` en `/api/v1` → rutas → 404 → `sentry` → `errorHandler`. Router de permission: `verifyToken` global + RBAC/Joi por ruta.

### Referencias

- `docs/application-context.md` §4, §8
- `apps/server/prisma/schema.prisma:843-873`
- `apps/server/src/utils/approval/approval-stamps.ts`, `apps/server/src/middleware/requireApprovalPermission.ts`
- `apps/server/src/modules/payroll/leave-deduction.ts`
- `openspec/changes/adjust-global-rate-limit/`
