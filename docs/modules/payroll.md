# Módulo: Payroll (Nóminas) — Server + Client

> Documentación técnica **actualizada** del módulo **Payroll**.
> arc42 / C4 / IEEE 1016 · End-to-end (frontend → backend).
> Backend: `apps/server/src/modules/payroll/` (TypeScript). Client: `apps/client/src/modules/payroll/`.
> **Estado real**: cálculo de nómina server-side y lifecycle de pago operativos; importes cifrados en reposo. Última revisión: 2026-12-28.

---

## 1. Metadatos

| Campo            | Valor                                                                       |
| ---------------- | --------------------------------------------------------------------------- |
| **Módulo**       | `payroll`                                                                   |
| **Estado real**  | Operativo (cálculo server-side, desglose de deducciones, lifecycle de pago) |
| **Path Server**  | `apps/server/src/modules/payroll/` (`.ts`)                                  |
| **Path Client**  | `apps/client/src/modules/payroll/` (`.jsx`, `.js`)                          |
| **Base URL API** | `/api/v1/payroll`                                                           |
| **Mounted at**   | `apps/server/src/routes/v1/index.ts:51` → `router.use('/payroll', payroll)` |

---

## 2. Introducción y Objetivos

Gestión de **nóminas por empleado y periodo (`month`/`year`)**: salario base, horas extra, deducciones y su desglose (`imss`, `isr`, `infonavit`, `otherDeductions`), bonos, cálculo de **total neto en servidor** (`computeNetPayment`), descuento de permisos/vacaciones no remunerados aprobados del periodo y estado de pago `DRAFT → PAID` (o `CANCELLED` desde DRAFT).

**Funcionalidades previstas:**

- Listado paginado con filtros `employeeId`, `month`, `year`, `paymentStatus`.
- Alta con cálculo de total y validación de desglose.
- Edición parcial con recálculo del total si cambian importes/empleado/periodo.
- Transición de estado de pago (`PAID` sella `paymentDate`), estados terminales.
- Borrado.
- Importes cifrados en reposo (AES-GCM) y descifrados al listar.

**Funcionalidades operativas hoy:** todas las anteriores.

---

## 3. Contexto y Alcance

```
[Admin/Manager] ──JWT+CSRF──▶ payroll ──▶ /api/v1/payroll
                                    ├── N:1 ──▶ employees (employeeId, salaryType)
                                    ├── N:1 ──▶ users (createdBy/updatedBy)
                                    └── lectura ─▶ vacation (no remuneradas aprobadas) / permission (no remunerados)
```

**In-Scope**: CRUD de nóminas, cálculo de total, validación de desglose, lifecycle de pago, descuento de ausencias no remuneradas, cifrado, RBAC.
**Out-of-Scope**: timbrado/CFDI, nómina electrónica, préstamos, acumulados anuales, cuentas bancarias.

---

## 4. Restricciones

| ID   | Restricción                                                                                      |
| ---- | ------------------------------------------------------------------------------------------------ |
| C-01 | PostgreSQL + Prisma ORM                                                                          |
| C-02 | Express + React + RTK Query                                                                      |
| C-03 | `verifyToken` en todo el router                                                                  |
| C-04 | Roles: **ADMIN, MANAGER** en todos los endpoints (+ permisos `can*Payroll`)                      |
| C-05 | `totalPayment` del cliente **se ignora**; se calcula en servidor (RN-ST-006)                     |
| C-06 | Desglose de deducciones: si se envía, `deductions = imss + isr + infonavit + otherDeductions`    |
| C-07 | `extraHours` obligatorio para empleados `HOURLY` (RN-ST-003)                                     |
| C-08 | Lifecycle: `DRAFT → PAID` (sella `paymentDate`) o `DRAFT → CANCELLED`; PAID/CANCELLED terminales |
| C-09 | Importes cifrados en reposo (middleware Prisma AES-GCM)                                          |
| C-10 | Paginación con `getSafePagination` (cap 100)                                                     |

---

## 5. Stack Tecnológico

Express, Prisma, PostgreSQL, Joi, React, RTK Query, React Hook Form + Zod, react-i18next, shadcn/ui, AES-GCM (middleware Prisma).

---

## 6. Arquitectura del Módulo

```
apps/server/src/modules/payroll/
├── types.ts                   # Payroll, PayrollFilters, inputs, datos de creación/actualización
├── dao.ts                     # listado + count (descifrado), CRUD, findEmployeeSalaryType
├── service.ts                 # cálculo de neto, desglose, lifecycle, recálculo en PATCH
├── controller.ts              # 5 handlers
├── routes.ts                  # 5 rutas + RBAC + Joi
├── schemas/payroll.joi.ts     # filters, create, update, status (+ breakdownMismatch)
├── compute.ts / compute.unit.test.ts
├── breakdown.ts / breakdown.unit.test.ts
├── leave-deduction.ts / leave-deduction.unit.test.ts
├── payroll.unit.test.ts
└── schemas/payroll.joi.unit.test.ts

apps/client/src/modules/payroll/
├── api/payrollApi.js          # 5 endpoints RTK Query (tag 'Payroll')
├── pages/Payroll.jsx          # 361 LOC
├── components/PayrollDatatable.jsx, PayrollDialog.jsx (676 LOC), PayrollFiltersForm.jsx
└── utils/schema.js, utils/enums.js
```

---

## 7. Building Blocks — Server

### Router (routes.ts)

Middleware global: `router.use(verifyToken)`. Todos los endpoints exigen roles `ADMIN`/`MANAGER` + permiso correspondiente.

| Método | Ruta          | Middlewares                                                                         | Handler                    |
| ------ | ------------- | ----------------------------------------------------------------------------------- | -------------------------- |
| GET    | `/`           | RBAC `canViewPayroll` → `validateQueryParams(payrollFiltersSchema)`                 | `getAllPayroll`            |
| POST   | `/`           | RBAC `canCreatePayroll` → `validateSchema(payrollCreateSchema)`                     | `createPayroll`            |
| DELETE | `/:id`        | RBAC `canDeletePayroll` → `validatePathParam`                                       | `deletePayrollById`        |
| PATCH  | `/:id`        | RBAC `canEditPayroll` → `validatePathParam` → `validateSchema(payrollUpdateSchema)` | `updatePayrollByIdPartial` |
| PATCH  | `/:id/status` | RBAC `canEditPayroll` → `validatePathParam` → `validateSchema(payrollStatusSchema)` | `transitionPayrollStatus`  |

### Controller (controller.ts)

- `getAllPayroll(req.safeQuery)` → `200 { dataList, total }` (mensaje `Payroll retrieved successfully`).
- `createPayroll(req.body, req.userId)` → `201`.
- `deletePayrollById(req.params.id)` → `200 'Payroll deleted successfully'`.
- `updatePayrollByIdPartial(id, req.body, req.userId)` → `200`.
- `transitionPayrollStatus(id, paymentStatus, req.userId)` → `200`.

### Service (service.ts)

- `getAllPayroll(filters)`: `getSafePagination`, guard `take > 0`, DAO.
- `createPayroll(data, userId)`:
  - `requireSalaryType(employeeId)` → 404 si empleado no existe.
  - Si `salaryType === 'HOURLY'` y `extraHours == null` → 400.
  - `assertDeductionBreakdown` sobre `deductions`/`imss`/`isr`/`infonavit`/`otherDeductions`.
  - Carga permisos/vacaciones no remunerados aprobados del periodo (`findApprovedUnpaidVacations` + `leave-deduction.ts`).
  - `computeNetPayment({ salaryType, baseSalary, extraHours, deductions, bonuses, period, leaves })` → total (ignora `totalPayment` del cliente).
  - Payload explícito: importes a string (cifrado en middleware), `createdOn`, `createdBy = userId`.
- `updatePayrollByIdPartial(id, data, userId)`: ignora `totalPayment`; si cambian campos de total (`employeeId`, `month`, `year`, `baseSalary`, `extraHours`, `deductions`, `bonuses`) o desglose: lee nómina guardada, valida desglose con valores efectivos, recalcula total con `computeNetPayment` usando el tipo de salario del empleado y ausencias del periodo; si no afecta, update parcial directo (`updatedOn`, `updatedBy`).
- `transitionPayrollStatus(id, paymentStatus, userId)`: 404 si no existe; `assertValidPayrollTransition` (400); idempotente si igual estado; `PAID` sella `paymentDate = new Date()`; update con `updatedOn/updatedBy`.
- `deletePayrollById(id)`: delete físico.

### DAO (dao.ts)

- `getAllPayroll`: `payroll.findMany` con filtros (`employeeId`, `month`, `year` por igualdad, `paymentStatus`) + `count`; `decryptResults(payrolls)`; includes de empleado/usuarios.
- `createPayroll`, `updatePayrollById`, `deletePayrollById`, `getPayrollById`, `findEmployeeSalaryType`.

### Helpers de cálculo

- `compute.ts`: `computeNetPayment` (fórmula por `salaryType`, bonos, deducciones, ausencias).
- `breakdown.ts`: `assertDeductionBreakdown` / `breakdownMismatch` (cuadre del desglose).
- `leave-deduction.ts`: descuento por permisos/vacaciones no remunerados aprobados.

### Tipos (types.ts)

`Payroll` (Prisma payload), `PayrollFilters`, `CreatePayrollInput`, `UpdatePayrollInput`, `CreatePayrollData`, `PayrollPaymentStatus`, etc.

### Validación Joi (schemas/payroll.joi.ts)

```ts
payrollFiltersSchema: employeeId?, month (1..12), year (1900..2100), paymentStatus? (DRAFT|PAID|CANCELLED),
                      limit (1..100), page (1..1000)
payrollCreateSchema:  employeeId req, month req, year req, baseSalary (>0, 2 dec) req,
                      extraHours? (≥0, 2 dec), deductions (≥0, 2 dec) req, totalPayment? (ignorado),
                      bonuses/imss/isr/infonavit/otherDeductions? (≥0, 2 dec)
                      + custom: si hay desglose, deductions = suma del desglose
payrollUpdateSchema:  parcial + .min(1); totalPayment? (ignorado)
payrollStatusSchema:  paymentStatus (DRAFT|PAID|CANCELLED) req
```

---

## 8. Building Blocks — Client

### RTK Query (api/payrollApi.js)

Tag `Payroll`. Endpoints: `getAllPayroll` (`GET /payroll` params), `createPayroll` (`POST /payroll`), `updatePayrollById` (`PATCH /payroll/:id`), `updatePayrollStatus` (`PATCH /payroll/:id/status`), `deletePayrollById` (`DELETE /payroll/:id`).

### Página y componentes

- **pages/Payroll.jsx** (361 LOC): listado paginado, filtros, diálogo, acciones de estado, alertas; carga `useGetAllEmployeesFiltersQuery`.
- **PayrollDialog.jsx** (676 LOC): formulario con empleado, periodo, salario base, horas extra, deducciones/desglose y bonos; muestra/valida el desglose.
- **PayrollDatatable.jsx** (135 LOC): tabla de nóminas con estado de pago.
- **PayrollFiltersForm.jsx** (232 LOC): filtros empleado, mes, año, estado de pago.

### Utils

- `schema.js` (135 LOC): schema Zod con `employeeId` numérico, `month`/`year`, `baseSalary`, `extraHours?` (obligatorio si `salaryType === 'HOURLY'`), `deductions` default 0, `bonuses/imss/isr/infonavit/otherDeductions?`, `totalPayment?`, `paymentStatus?`; refinements: `extraHours` para HOURLY y cuadre del desglose (±0.005).
- `enums.js` (14 LOC): estados de pago (`DRAFT`, `PAID`, `CANCELLED`).

---

## 9. Modelo de Datos

### `payroll` (schema.prisma:724-748)

| Columna           | Tipo          | Constraints / default  |
| ----------------- | ------------- | ---------------------- |
| `id`              | Int           | PK autoincrement       |
| `employeeId`      | Int           | FK → employees.id      |
| `month`           | Int           |                        |
| `year`            | Int           |                        |
| `baseSalary`      | String        | VarChar(128) — cifrado |
| `extraHours`      | String        | VarChar(128) — cifrado |
| `deductions`      | String        | VarChar(128) — cifrado |
| `totalPayment`    | String        | VarChar(128) — cifrado |
| `bonuses`         | String?       | VarChar(128) — cifrado |
| `imss`            | String?       | VarChar(128) — cifrado |
| `isr`             | String?       | VarChar(128) — cifrado |
| `infonavit`       | String?       | VarChar(128) — cifrado |
| `otherDeductions` | String?       | VarChar(128) — cifrado |
| `paymentStatus`   | payrollStatus | default `DRAFT`        |
| `paymentDate`     | DateTime?     |                        |
| `createdBy`       | Int           | FK → users.id          |
| `createdOn`       | DateTime      | Timestamp(3)           |
| `updatedBy`       | Int?          | FK → users.id          |
| `updatedOn`       | DateTime?     | Timestamp(3)           |

### `enum SalaryType` (schema.prisma:791-795) y `enum payrollStatus`

`SalaryType`: `MONTHLY`, `HOURLY`, `PER_PROJECT`. `payrollStatus`: `DRAFT`, `PAID`, `CANCELLED`.

### Relaciones

`payroll` N:1 `employees` (`payrollEmployee`), N:1 `users` (`userPayrollCreated`/`Updated`). Sin UNIQUE por `(employeeId, month, year)` (ver §13 M-1).

---

## 10. Contratos de API

Base `/api/v1` · Auth Bearer · CSRF en mutaciones. Roles permitidos: ADMIN, MANAGER.

### `GET /payroll`

Query (whitelist): `employeeId?`, `month?` 1..12, `year?` 1900..2100, `paymentStatus?` (DRAFT|PAID|CANCELLED), `limit?` 1..100, `page?` 1..1000.
`200` → `{ dataList: [payroll descifrado con empleado/usuarios], total }`.

### `POST /payroll`

Body `payrollCreateSchema` (ver §7). `201` → nómina con total calculado · `400` (Joi, HOURLY sin extraHours, desglose no cuadra) · `401` · `403` · `404` (empleado inexistente).

### `PATCH /payroll/:id`

Path numérico. Body parcial (`.min(1)`). Si afecta total/desglose, recalcula y valida. `200` → actualizado · `400` · `401` · `403` · `404`.

### `PATCH /payroll/:id/status`

Body `{ paymentStatus: DRAFT|PAID|CANCELLED }`. `200` → nómina · `400` transición inválida · `404`.

### `DELETE /payroll/:id`

`200` → eliminada · `401` · `403` · `404`.

---

## 11. Validación

### Joi (Server) — `schemas/payroll.joi.ts`

Como en §7; `allowUnknown:false`. Validación custom de cuadre del desglose. `totalPayment` se acepta por compatibilidad pero se ignora.

### Zod (Client) — `utils/schema.js`

Preprocesa strings vacíos; refinements de `extraHours` para HOURLY y de desglose; `paymentStatus` enum; `.passthrough()`. `salaryType` se deriva del empleado seleccionado.

**Mismo contrato** salvo que el cliente aún valida `totalPayment` si presente (informativo) y el servidor lo ignora por diseño.

---

## 12. Seguridad

**Limpio (verificado):**

- Auth: `router.use(verifyToken)`.
- Authz: RBAC por endpoint; solo ADMIN/MANAGER; fail-closed.
- Integridad: `totalPayment` no se acepta del cliente; se recalcula server-side (evita manipulación de montos).
- Validación de desglose y de `extraHours` obligatorias.
- Importes cifrados en reposo (AES-GCM en middleware Prisma) y descifrados solo al leer para roles autorizados.
- Lifecycle de pago con transiciones validadas y terminales.
- Path param validado (`validatePathParam`).
- Sin SQL crudo de usuario (Prisma/Dao con filtros tipados).

**Hallazgos:**

- **[MEDIUM] A04** — `PATCH /payroll/:id` permite editar importes de una nómina ya `PAID` o `CANCELLED` (no valida `paymentStatus` en update).
- **[LOW] A01** — bypass admin en `verifyRole.ts` por `isAdmin`/`roleId===1`/`jwtId===1`.
- **[MEDIUM] A04** — rate limiter general no registrado.
- **[LOW] A01** — borrado físico de nómina sin auditoría.

---

## 13. Bugs y Deuda Técnica (estado real)

### CRITICAL / HIGH

Ninguno identificado.

### MEDIUM

- **M-1** `[domain:invariant]` — No existe `@@unique([employeeId, month, year])` en `payroll`: se pueden crear dos nóminas para el mismo empleado y periodo. Fix: añadir constraint con migración y mapear P2002 a 409.
- **M-2** `[domain:invariant]` — `updatePayrollByIdPartial` y `deletePayrollById` no bloquean cambios/borrado de nóminas `PAID` (estado terminal lógico). Fix: rechazar PATCH/DELETE cuando `paymentStatus === 'PAID'` (o exigir rol superior).
- **M-3** `[design]` — `payrollFiltersSchema`: `month`/`year` aceptan `''` y `employeeId` acepta `''`; el DAO debe normalizarlos (comparación por igualdad documentada en `dao.ts`).
- **M-4** `[correctness]` — `updatePayrollByIdPartial`: si un PATCH cambia `month`/`year` únicamente, recalcula total con ausencias del nuevo periodo (correcto), pero no valida que las ausencias sigan correspondiendo; riesgo de doble descuento entre periodos.
- **M-5** `[domain:audit]` — delete físico sin trazabilidad; transición de estado no deja historial (solo `updatedBy/On`).

### LOW / NIT

- **LOW** — `payroll/service.ts`: guard `take <= 0` inalcanzable.
- **LOW** — `controller.transitionPayrollStatus` no usa mensaje en `globalResponse` a diferencia de los demás handlers.
- **LOW** — `dao.ts`: `getAllPayroll` devuelve importes descifrados también a listados; aceptable por rol, sin proyección.
- **LOW** — `routes.ts`: JSDoc menciona estados `DRAFT/PAID/CANCELLED` con descripciones copiadas.
- **NIT** — `payroll/types.ts`: campo `paymentStatus` tipado como enum Prisma `payrollStatus`; nombres mixtos.
- **NIT** — `enums.js` cliente duplica `DRAFT/PAID/CANCELLED`.

### Reglas de negocio (invariantes)

| #   | Regla                                                          | Cumple?                                      |
| --- | -------------------------------------------------------------- | -------------------------------------------- |
| R1  | `totalPayment` lo calcula el servidor (ignora cliente)         | ✅ service create/update                     |
| R2  | Desglose debe sumar `deductions`                               | ✅ Joi custom + service                      |
| R3  | `extraHours` obligatorio para empleados HOURLY                 | ✅ service + Zod                             |
| R4  | Nómina descontó ausencias no remuneradas aprobadas del periodo | ✅ `computeNetPayment` + vacaciones/permisos |
| R5  | Transición `DRAFT→PAID` sella `paymentDate`                    | ✅ service                                   |
| R6  | `PAID`/`CANCELLED` terminales                                  | ✅ `assertValidPayrollTransition`            |
| R7  | Reenviar mismo estado = no-op                                  | ✅ service                                   |
| R8  | `createdBy`/`updatedBy` del token                              | ✅ controller                                |
| R9  | Importes cifrados en reposo                                    | ✅ middleware AES-GCM                        |
| R10 | Una nómina por empleado y periodo                              | ❌ sin constraint (M-1)                      |
| R11 | Nómina PAID no editable                                        | ❌ (M-2)                                     |
| R12 | Borrado con trazabilidad                                       | ❌ delete físico                             |

---

## 14. Cobertura y Tests

- **Server**: `payroll.unit.test.ts`, `compute.unit.test.ts`, `breakdown.unit.test.ts`, `leave-deduction.unit.test.ts`, `schemas/payroll.joi.unit.test.ts`; integración `tests/integration/payroll/payroll-payment-tracking.integration.test.ts`.
- **Client**: sin tests unitarios propios encontrados (`Payroll*` solo tests de componentes? verificar; no hay `.test` en el módulo).
- **E2E**: sin spec propia.

---

## 15. Seguridad y Permisos (detalle)

Permisos seedeados: `canViewPayroll`, `canCreatePayroll`, `canEditPayroll`, `canDeletePayroll`. Roles admitidos: `ADMIN`, `MANAGER` (USER no). `verifyRole`: ADMIN bypass; no-admin requiere rol + permiso (fail-closed). Acceso a datos sensibles limitado por rol y cifrado en reposo. Sin gating de permisos en frontend.

---

## 16. Glosario

| Término               | Definición                                                           |
| --------------------- | -------------------------------------------------------------------- |
| **payroll**           | Registro de nómina de un empleado en un periodo                      |
| **paymentStatus**     | DRAFT / PAID / CANCELLED (lifecycle de pago)                         |
| **paymentDate**       | Fecha sellada al pasar a PAID                                        |
| **Desglose**          | `imss`, `isr`, `infonavit`, `otherDeductions` que suman `deductions` |
| **computeNetPayment** | Función que calcula el total a pagar                                 |
| **leave-deduction**   | Descuento por ausencias no remuneradas aprobadas                     |

---

## 17. Apéndices

### Archivos (LOC)

```
SERVER: types.ts, dao.ts, service.ts, controller.ts, routes.ts,
        schemas/payroll.joi.ts, compute.ts, breakdown.ts, leave-deduction.ts,
        payroll.unit.test.ts, compute.unit.test.ts, breakdown.unit.test.ts,
        leave-deduction.unit.test.ts, schemas/payroll.joi.unit.test.ts
CLIENT: api/payrollApi.js (70), pages/Payroll.jsx (361),
        PayrollDatatable.jsx (135), PayrollDialog.jsx (676),
        PayrollFiltersForm.jsx (232), utils/schema.js (135), utils/enums.js (14)
```

### Middleware Stack (global, app.ts)

`helmet` → `permissions-policy` → `express.urlencoded` → `express.json` → `cookieParser` → `cors` → `telemetry` → `csrfConditional` en `/api/v1` → rutas → 404 → `sentry` → `errorHandler`. Router de payroll: `verifyToken` global + RBAC/Joi por ruta. Cifrado: `encryptionMiddleware` sobre Prisma.

### Referencias

- `docs/application-context.md` §4, §8
- `apps/server/prisma/schema.prisma:724-748, 791-809`
- `apps/server/src/modules/payroll/{compute,breakdown,leave-deduction}.ts`
- `apps/server/src/modules/vacation/`, `apps/server/src/modules/permission/`, `apps/server/src/modules/employees/`
