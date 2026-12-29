# Módulo: Attendance (Asistencia) — Server + Client

> Documentación técnica **actualizada** del módulo **Attendance**.
> arc42 / C4 / IEEE 1016 · End-to-end (frontend → backend).
> Backend: `apps/server/src/modules/attendance/` (TypeScript). Client: `apps/client/src/modules/attendance/`.
> **Estado real**: CRUD de registros operativo; sin deduplicación por día y mismatch de `workedHours` (ver §13). Última revisión: 2026-12-28.

---

## 1. Metadatos

| Campo            | Valor                                                                             |
| ---------------- | --------------------------------------------------------------------------------- |
| **Módulo**       | `attendance`                                                                      |
| **Estado real**  | Operativo con hallazgos de invariantes                                            |
| **Path Server**  | `apps/server/src/modules/attendance/` (`.ts`)                                     |
| **Path Client**  | `apps/client/src/modules/attendance/` (`.jsx`, `.js`)                             |
| **Base URL API** | `/api/v1/attendance`                                                              |
| **Mounted at**   | `apps/server/src/routes/v1/index.ts:49` → `router.use('/attendance', attendance)` |

---

## 2. Introducción y Objetivos

Registro de **asistencia** por empleado y fecha: hora de entrada/salida (`entryTime`/`exitTime`, `HH:mm`) y horas trabajadas (`workedHours` Decimal(18,2)). Listado paginado con filtros por empleado y rango de fechas.

**Funcionalidades previstas:**

- Listado paginado con filtros `employeeId`, `fromDate`, `toDate`.
- Alta, edición parcial y borrado de registros de asistencia.
- Registro de autor (`createdBy/createdOn`, `updatedBy/updatedOn`).

**Funcionalidades operativas hoy:** CRUD y listado; `workedHours` se acepta tal cual (no se recalcula desde las horas), no se valida coherencia entrada/salida ni duplicados por empleado+día.

---

## 3. Contexto y Alcance

```
[Admin/Manager/User] ──JWT+CSRF──▶ attendance ──▶ /api/v1/attendance
                                        ├── N:1 ──▶ employees (employeeId)
                                        └── N:1 ──▶ users (createdBy/updatedBy)
```

**In-Scope**: CRUD de asistencia, filtros por empleado/rango, paginación, RBAC.
**Out-of-Scope**: cálculo automático de horas extra, integración con nómina (consume horas por otras vías), turnos/horarios, ausencias (módulo `permission`/`vacation`), biometrico.

---

## 4. Restricciones

| ID   | Restricción                                                                                                        |
| ---- | ------------------------------------------------------------------------------------------------------------------ |
| C-01 | PostgreSQL + Prisma ORM                                                                                            |
| C-02 | Express + React + RTK Query                                                                                        |
| C-03 | `verifyToken` en todo el router                                                                                    |
| C-04 | GET: ADMIN, MANAGER, USER + `canViewAttendance`; mutaciones: **ADMIN/MANAGER** + `canCreate/Edit/DeleteAttendance` |
| C-05 | Fecha y horas obligatorias; `entryTime`/`exitTime` ≤5 chars; `workedHours` > 0                                     |
| C-06 | Paginación con `getSafePagination` (cap 100)                                                                       |

---

## 5. Stack Tecnológico

Express, Prisma, PostgreSQL, Joi, React, RTK Query, React Hook Form + Zod, date-fns, react-i18next, shadcn/ui.

---

## 6. Arquitectura del Módulo

```
apps/server/src/modules/attendance/
├── types.ts                       # Attendance, AttendanceListRow, inputs, filtros
├── dao.ts                         # listado + count, create/update/delete
├── service.ts                     # paginación, normalización, createdBy/updatedBy
├── controller.ts                  # 4 handlers
├── routes.ts                      # 4 rutas + RBAC + Joi
└── schemas/attendance.joi.ts      # filters, create, update

apps/client/src/modules/attendance/
├── api/attendanceApi.js           # 4 endpoints RTK Query (tag 'Attendance')
├── pages/Attendance.jsx
├── components/AttendanceDatatable.jsx, AttendanceDialog.jsx, AttendanceFiltersForm.jsx
└── utils/schema.js
```

---

## 7. Building Blocks — Server

### Router (routes.ts)

Middleware global: `router.use(verifyToken)`.

| Método | Ruta   | Middlewares                                                                                                 | Handler                |
| ------ | ------ | ----------------------------------------------------------------------------------------------------------- | ---------------------- |
| GET    | `/`    | RBAC `{ADMIN,MANAGER,USER + canViewAttendance}` → `validateQueryParams(attendanceFiltersSchema)`            | `getAllAttendance`     |
| POST   | `/`    | RBAC `{ADMIN,MANAGER + canCreateAttendance}` → `validateSchema(attendanceCreateSchema)`                     | `createAttendance`     |
| DELETE | `/:id` | RBAC `{ADMIN,MANAGER + canDeleteAttendance}` → `validatePathParam`                                          | `deleteAttendanceById` |
| PATCH  | `/:id` | RBAC `{ADMIN,MANAGER + canEditAttendance}` → `validatePathParam` → `validateSchema(attendanceUpdateSchema)` | `patchAttendanceById`  |

### Controller (controller.ts)

- `getAllAttendance(req.safeQuery)` → `200 { dataList, total }`.
- `createAttendance(req.body, req.userId)` → `201`.
- `deleteAttendanceById(req.params.id)` → `200`.
- `patchAttendanceById(id, req.body, req.userId)` → `200`.

### Service (service.ts)

- `getAllAttendance({ employeeId, fromDate, toDate, limit, page })`: `getSafePagination`, guard `take > 0`, DAO.
- `createAttendance(data, userId)`: normaliza `employeeId`, `date` a Date; `createdOn = new Date()`, `createdBy = userId`; DAO.
- `updateAttendanceById(id, data, userId)`: `updatedOn`, `updatedBy`, normaliza `employeeId`/`date` (no usado por la ruta; la ruta usa patch).
- `patchAttendanceById(id, data, userId)`: `updatedOn`, `updatedBy`; DAO update parcial.
- `deleteAttendanceById(id)`: borrado físico.

### DAO (dao.ts)

- `getAllAttendance(filters, take, skip)`: `attendance.findMany` con filtros `employeeId`, `date >= fromDate`, `date <= toDate`; includes de empleado/usuarios; `count` separado.
- `createAttendance`: `attendance.create`.
- `updateAttendanceById`: `attendance.update` parcial.
- `deleteAttendanceById`: `attendance.delete`.

### Tipos (types.ts)

`Attendance`, `AttendanceListRow`, `CreateAttendanceInput`, `UpdateAttendanceInput`, `AttendanceFilters`, `CreateAttendanceData`, `UpdateAttendanceData`, `AttendanceServiceResult`.

### Validación Joi (schemas/attendance.joi.ts)

```ts
attendanceFiltersSchema: employeeId? (int allow ''), fromDate?/toDate? (date allow ''),
                         limit (1..100), page (1..1000)
attendanceCreateSchema:  employeeId req, date req, entryTime (≤5 req), exitTime (≤5 req),
                         workedHours (positive 2 dec req)
attendanceUpdateSchema:  parcial + .min(1)
```

---

## 8. Building Blocks — Client

### RTK Query (api/attendanceApi.js)

Tag `Attendance`. Endpoints: `getAllAttendance` (`GET /attendance` params), `createAttendance` (`POST /attendance`), `updateAttendanceById` (`PATCH /attendance/:id`), `deleteAttendanceById` (`DELETE /attendance/:id`).

### Página y componentes

- **pages/Attendance.jsx**: listado paginado con `useLazyGetAllAttendanceQuery` y catálogo de empleados (`useGetAllEmployeesFiltersQuery`); `useQueryData`/`useLoadingState`; diálogo y alertas.
- **AttendanceDatatable.jsx** (+ snapshot test): tabla de asistencia.
- **AttendanceDialog.jsx**: formulario con empleado, fecha, entrada, salida y `workedHours`.
- **AttendanceFiltersForm.jsx**: filtros empleado y rango de fechas.

### Utils (utils/schema.js)

`AttendanceSchema` Zod: `employeeId` preprocess string→number int positivo, `date` Date, `entryTime`/`exitTime` regex `^([01]\d|2[0-3]):([0-5]\d)$`, `workedHours` preprocess string→number **`.int()`** > 0, `.passthrough()`.

---

## 9. Modelo de Datos

### `attendance` (schema.prisma:707-721)

| Columna       | Tipo      | Constraints / default |
| ------------- | --------- | --------------------- |
| `id`          | Int       | PK autoincrement      |
| `employeeId`  | Int       | FK → employees.id     |
| `date`        | DateTime  | Timestamp(3)          |
| `entryTime`   | String    | VarChar(5)            |
| `exitTime`    | String    | VarChar(5)            |
| `workedHours` | Decimal   | Decimal(18,2)         |
| `createdBy`   | Int       | FK → users.id         |
| `createdOn`   | DateTime  | Timestamp(3)          |
| `updatedBy`   | Int?      | FK → users.id         |
| `updatedOn`   | DateTime? | Timestamp(3)          |

Sin UNIQUE `(employeeId, date)`; sin estado/notas (pese a JSDoc de service); sin índices propios.

### Relaciones

`attendance` N:1 `employees` (`attendanceEmployee`), N:1 `users` (`userAttendanceCreated`/`Updated`). `employees` tiene inversa 1:N `attendance`.

---

## 10. Contratos de API

Base `/api/v1` · Auth Bearer · CSRF en mutaciones.

### `GET /attendance`

Query (whitelist): `employeeId?`, `fromDate?`, `toDate?`, `limit?` 1..100, `page?` 1..1000.
`200` → `{ dataList: [attendance con empleado/usuarios], total }` · `400` · `401` · `403`.

### `POST /attendance`

Body `{ employeeId, date, entryTime (≤5), exitTime (≤5), workedHours (>0, 2 dec) }`.
`201` → registro creado · `400` · `401` · `403` (solo ADMIN/MANAGER).

### `PATCH /attendance/:id`

Path numérico. Body parcial (`.min(1)`). `200` → actualizado · `400` · `401` · `403` · `404`.

### `DELETE /attendance/:id`

`200` → eliminado · `401` · `403` · `404`.

---

## 11. Validación

### Joi (Server) — `schemas/attendance.joi.ts`

Como en §7; `allowUnknown:false`. `entryTime`/`exitTime` solo longitud ≤5 (sin regex de formato); `fromDate`/`toDate` sin validación cruzada.

### Zod (Client) — `utils/schema.js`

Regex `HH:mm` para horas; **`workedHours` como entero (`.int()`)** mientras el servidor admite 2 decimales (`Decimal(18,2)`) → mismatch (H-1).

**Mismatches conocidos:**

- El cliente rechaza horas fraccionadas (p. ej. 7.5); el servidor las acepta.
- El cliente no valida `exitTime > entryTime` ni coherencia con `workedHours`; el servidor tampoco.

---

## 12. Seguridad

**Limpio (verificado):**

- Auth: `router.use(verifyToken)`.
- Authz: RBAC por endpoint; GET incluye USER, mutaciones solo ADMIN/MANAGER; fail-closed.
- Sin SQL crudo (Prisma).
- Path param validado (`validatePathParam`).
- `createdBy`/`updatedBy` desde JWT (`req.userId`).
- Paginación acotada.

**Hallazgos:**

- **[LOW] A01** — bypass admin en `verifyRole.ts` por `isAdmin`/`roleId===1`/`jwtId===1`.
- **[MEDIUM] A04** — rate limiter general no registrado.
- **[LOW] A01** — borrado físico sin log de auditoría.
- **[LOW] A04** — `workedHours` confiado tal cual (no derivado de `entryTime`/`exitTime`), manipulable para inflar horas.

---

## 13. Bugs y Deuda Técnica (estado real)

### CRITICAL / HIGH

**H-1 — `workedHours` entero en cliente vs decimal en servidor** `[correctness]`
`apps/client/src/modules/attendance/utils/schema.js`: `workedHours` usa `.int()`, pero `schema.prisma` lo declara `Decimal(18,2)` y Joi `precision(2)`. No se pueden guardar desde la UI registros con horas fraccionadas (p. ej. 7.5). Fix: usar `multipleOf(0.01)`/precisión de 2 decimales en Zod.

### MEDIUM

- **M-1** `[domain:invariant]` — Sin UNIQUE `(employeeId, date)` ni validación de duplicado: se pueden crear múltiples registros para el mismo empleado y día. Fix: constraint + mapeo 409.
- **M-2** `[correctness]` — `workedHours` no se valida contra `entryTime`/`exitTime`; un cliente puede enviar horas arbitrarias. Fix: calcular o comprobar coherencia en el service.
- **M-3** `[correctness]` — `updateAttendanceById` (invocado internamente) normaliza `date` a `new Date(data.date)` sin comprobar que venga; el flujo HTTP usa `patchAttendanceById` (parcial), pero la función queda frágil si se reutiliza. Fix: eliminar duplicidad o compartir builder parcial.
- **M-4** `[correctness]` — JSDoc de service/controller describe campos inexistentes (`checkInTime/checkOutTime`, `status PRESENT/ABSENT/LATE/HALF_DAY`, `notes`); confunde contratos.
- **M-5** `[domain:audit]` — borrado físico sin trazabilidad.

### LOW / NIT

- **LOW** — `fromDate`/`toDate` sin validación `fromDate <= toDate`.
- **LOW** — `entryTime`/`exitTime`: Joi solo `max(5)` sin formato; un valor `"999"` pasa si cumple longitud.
- **LOW** — `service.ts`: guard `take <= 0` inalcanzable.
- **LOW** — `dao.ts`: listado y count duplican filtros (riesgo de drift).
- **NIT** — `routes.ts`: JSDoc swagger extenso con ejemplos genéricos.
- **NIT** — `AttendanceDialog.jsx` sin test propio de lógica.

### Reglas de negocio (invariantes)

| #   | Regla                                                       | Cumple?                                     |
| --- | ----------------------------------------------------------- | ------------------------------------------- |
| R1  | `employeeId` es FK real                                     | ✅ Prisma                                   |
| R2  | `date`, `entryTime`, `exitTime`, `workedHours` obligatorios | ✅ Joi create                               |
| R3  | `workedHours` > 0                                           | ✅ Joi; ❌ Zod cliente para decimales (H-1) |
| R4  | Formato `HH:mm` en horas                                    | ✅ Zod; ❌ Joi (solo longitud)              |
| R5  | Coherencia `workedHours` con entrada/salida                 | ❌ valida nada (M-2)                        |
| R6  | Un registro por empleado y día                              | ❌ sin constraint (M-1)                     |
| R7  | `createdBy`/`updatedBy` del token                           | ✅ controller/service                       |
| R8  | Paginación acotada                                          | ✅ `getSafePagination`                      |
| R9  | Mutaciones solo ADMIN/MANAGER                               | ✅ RBAC                                     |
| R10 | Borrado con trazabilidad                                    | ❌ delete físico                            |

---

## 14. Cobertura y Tests

- **Server**: sin tests unitarios ni de integración propios de `attendance`.
- **Client**: `AttendanceDatatable.ui.test.jsx` (+ snapshot). Sin tests de `AttendanceDialog`, `AttendanceFiltersForm`, `schema`.
- **E2E**: sin spec propia.

---

## 15. Seguridad y Permisos (detalle)

Permisos seedeados: `canViewAttendance`, `canCreateAttendance`, `canEditAttendance`, `canDeleteAttendance`. Roles: `ADMIN`, `MANAGER`, `USER` en GET; `ADMIN`, `MANAGER` en POST/PATCH/DELETE. `verifyRole`: ADMIN bypass; no-admin requiere rol + permiso (fail-closed). Sin gating de permisos en frontend.

---

## 16. Glosario

| Término                  | Definición                                         |
| ------------------------ | -------------------------------------------------- |
| **attendance**           | Registro de asistencia de un empleado en una fecha |
| **entryTime / exitTime** | Hora de entrada/salida en formato `HH:mm`          |
| **workedHours**          | Horas trabajadas (Decimal 18,2)                    |
| **fromDate/toDate**      | Rango de filtro sobre `date`                       |
| **patchAttendance**      | Actualización parcial usada por HTTP               |

---

## 17. Apéndices

### Archivos (LOC)

```
SERVER: types.ts, dao.ts, service.ts, controller.ts, routes.ts,
        schemas/attendance.joi.ts
CLIENT: api/attendanceApi.js, pages/Attendance.jsx,
        AttendanceDatatable.jsx, AttendanceDialog.jsx, AttendanceFiltersForm.jsx,
        utils/schema.js
```

### Middleware Stack (global, app.ts)

`helmet` → `permissions-policy` → `express.urlencoded` → `express.json` → `cookieParser` → `cors` → `telemetry` → `csrfConditional` en `/api/v1` → rutas → 404 → `sentry` → `errorHandler`. Router de attendance: `verifyToken` global + RBAC/Joi por ruta.

### Referencias

- `docs/application-context.md` §4, §8
- `apps/server/prisma/schema.prisma:707-721`
- `apps/server/src/modules/employees/`
- `openspec/changes/adjust-global-rate-limit/`
