# Módulo: Expenses (Gastos) — Server + Client

> Documentación técnica **actualizada** del módulo **Expenses**.
> arc42 / C4 / IEEE 1016 · End-to-end (frontend → backend).
> Backend: `apps/server/src/modules/expenses/` (TypeScript). Client: `apps/client/src/modules/expenses/`.
> **Estado real**: CRUD de gastos operativo con proveedor opcional y categoría/pago tipados; filtros y filtering de cliente con brechas menores (ver §13). Última revisión: 2026-12-28.

---

## 1. Metadatos

| Campo            | Valor                                                                         |
| ---------------- | ----------------------------------------------------------------------------- |
| **Módulo**       | `expenses`                                                                    |
| **Estado real**  | Operativo (importe Decimal, proveedor opcional, categoría enum)               |
| **Path Server**  | `apps/server/src/modules/expenses/` (`.ts`)                                   |
| **Path Client**  | `apps/client/src/modules/expenses/` (`.jsx`, `.js`)                           |
| **Base URL API** | `/api/v1/expenses`                                                            |
| **Mounted at**   | `apps/server/src/routes/v1/index.ts:56` → `router.use('/expenses', expenses)` |

---

## 2. Introducción y Objetivos

Registro de **gastos operativos**: descripción, importe (`total` Decimal(18,2)), categoría (`expenseCategory`), método de pago opcional (`paymentMethod`), proveedor opcional (`providerId` → `productProviders`) y evidencia (`receiptUrl` URL http/https). Listado paginado con filtros por descripción/categoría/método/proveedor/rango de fechas/rango de importe y trazabilidad de creación/edición.

**Funcionalidades previstas:**

- Listado paginado con joins a usuarios creador/editor (y proveedor).
- Alta con validación de proveedor existente.
- Edición parcial con `updatedBy` y validación de proveedor.
- Borrado.
- Validación Joi estricta (categoría enum, método de pago enum, importe > 0 2 decimales, URL de recibo).

**Funcionalidades operativas hoy:** todas las anteriores.

---

## 3. Contexto y Alcance

```
[Admin/Manager] ──JWT+CSRF──▶ expenses ──▶ /api/v1/expenses
                                     ├── N:1 ──▶ users (createdBy/updatedBy)
                                     └── N:1 opcional ──▶ productProviders (providerId, Restrict)
```

**In-Scope**: CRUD de gastos, categorización, método de pago, proveedor opcional, URL de recibo, filtros y paginación, RBAC.
**Out-of-Scope**: carga de archivos de recibo (solo URL), aprobación/workflow, contabilidad/IVA, presupuestos, pago efectivo y conciliación, recurrencia.

---

## 4. Restricciones

| ID   | Restricción                                                                                                     |
| ---- | --------------------------------------------------------------------------------------------------------------- |
| C-01 | PostgreSQL + Prisma ORM                                                                                         |
| C-02 | Express + React + RTK Query                                                                                     |
| C-03 | `verifyToken` en todo el router                                                                                 |
| C-04 | Roles: **ADMIN, MANAGER** + permisos `canViewExpense`, `canCreateExpense`, `canEditExpense`, `canDeleteExpense` |
| C-05 | `description` ≤255 req; `total` > 0 con 2 decimales; `category` enum de 14 valores                              |
| C-06 | `paymentMethod` ∈ {CASH, CARD, TRANSFER, OTHER} opcional; `providerId` opcional y existente                     |
| C-07 | `receiptUrl` URL http/https ≤2048 opcional                                                                      |
| C-08 | `providerId` con `onDelete: Restrict`: no se borra proveedor con gastos                                         |
| C-09 | Paginación `limit` 1..100, `page` 1..1000                                                                       |

---

## 5. Stack Tecnológico

Express, Prisma (`$queryRaw` listado + count), PostgreSQL, Joi, React, RTK Query, React Hook Form + Zod, react-i18next, shadcn/ui, TanStack Table.

---

## 6. Arquitectura del Módulo

```
apps/server/src/modules/expenses/
├── types.ts
├── dao.ts                                   # listado raw + count, providerExists, CRUD
├── service.ts                               # paginación, validación proveedor, createdBy/updatedBy
├── controller.ts                            # 4 handlers
├── routes.ts                                # 4 rutas + RBAC + Joi
└── schemas/expenses.joi.ts                  # filters, create, update

apps/client/src/modules/expenses/
├── api/expensesApi.js                       # 4 endpoints RTK Query (tag 'Expenses')
├── pages/Expenses.jsx
├── components/ExpensesDatatable.jsx (+ .ui.test + snapshot),
│             ExpensesDialog.jsx, ExpensesFiltersForm.jsx
└── utils/{schema.js, enums.js, index.js}    # + schema.test.js, schema.unit.test.js
```

---

## 7. Building Blocks — Server

### Router (routes.ts)

Middleware global: `router.use(verifyToken)`.

| Método | Ruta   | Middlewares                                                                                           | Handler             |
| ------ | ------ | ----------------------------------------------------------------------------------------------------- | ------------------- |
| GET    | `/`    | RBAC `{ADMIN,MANAGER + canViewExpense}` → `validateQueryParams(expenseFiltersSchema)`                 | `getAllExpenses`    |
| POST   | `/`    | RBAC `{ADMIN,MANAGER + canCreateExpense}` → `validateSchema(expenseCreateSchema)`                     | `createExpense`     |
| DELETE | `/:id` | RBAC `{ADMIN,MANAGER + canDeleteExpense}` → `validatePathParam`                                       | `deleteExpenseById` |
| PATCH  | `/:id` | RBAC `{ADMIN,MANAGER + canEditExpense}` → `validatePathParam` → `validateSchema(expenseUpdateSchema)` | `patchExpenseById`  |

### Controller (controller.ts)

- `getAllExpenses(req.safeQuery)` → `200 { dataList, total }`.
- `createExpense(req.body, req.userId)` → `201`.
- `deleteExpenseById(id)` → `200 { message: 'Expense deleted successfully' }`.
- `patchExpenseById(id, req.body, req.userId)` → `200`.

### Service (service.ts)

- `assertProviderExists(providerId?)`: si viene `providerId` y no existe → `ClientError('Provider not found', 400)`.
- `getAllExpenses(filters)`: `getSafePagination`, guard `take > 0`, DAO.
- `createExpense(data, userId)`: valida proveedor; `createdOn = new Date()`, `createdBy = userId`; DAO.
- `deleteExpenseById(id)`: DAO.
- `patchExpenseById(id, data, userId)`: valida proveedor si viene; `updatedOn`, `updatedBy = userId`; DAO.

### DAO (dao.ts)

- `getAllExpenses`: `$queryRaw` con joins a `users` (creador/editor) y proveedor; filtros (`description`/`category` contains, `paymentMethod`, `providerId`, rango `createdOn` o fechas, rango `total`); `ORDER BY createdOn DESC`; `LIMIT/OFFSET`; count.
- `providerExists(id)`: count > 0.
- `createExpense`: `expenses.create` con `connect` a `userExpenseCreated` y `expenseProvider` opcional.
- `deleteExpenseById`: delete físico.
- `patchExpenseById`: update parcial con `connect` de `userExpenseUpdated` y proveedor opcional.

### Validación Joi (schemas/expenses.joi.ts)

```ts
expenseFiltersSchema: description? ≤255 allow '', category? ≤100 allow '',
  paymentMethod? (CASH|CARD|TRANSFER|OTHER allow ''), providerId? (int >0 allow ''),
  fromDate?/toDate? (iso, toDate ≥ fromDate), minTotal? ≥0, maxTotal? ≥ minTotal,
  limit 1..100, page 1..1000
expenseCreateSchema:  description ≤255 req, total >0 precision(2) req,
  category (RENTAL|UTILITIES|SALARIES|SUPPLIES|TRANSPORT|MAINTENANCE|MARKETING|SOFTWARE|
            PROFESSIONAL_SERVICES|TAXES|BANK_FEES|TRAVEL|TRAINING|OTHER) req,
  paymentMethod? (enum allow null), providerId? (int >0 allow null),
  receiptUrl? (uri http/https ≤2048 allow '', null)
expenseUpdateSchema:  mismos campos opcionales, allow null/'' donde aplique; .min(1)
```

---

## 8. Building Blocks — Client

### RTK Query (api/expensesApi.js)

Tag `Expenses`. Endpoints: `getAllExpenses` (`GET /expenses` params), `createExpense` (`POST /expenses`), `updateExpenseById` (`PATCH /expenses/:id`), `deleteExpenseById` (`DELETE /expenses/:id`).

### Página y componentes

- **pages/Expenses.jsx**: listado paginado con `useLazyGetAllExpensesQuery` y catálogo de proveedores (`useGetAllProvidersFiltersQuery`), `useQueryData`/`useLoadingState`, filtros, diálogo y alertas.
- **ExpensesDatatable.jsx** (+ snapshot test): tabla de gastos (descripción, categoría, importe, método, proveedor, recibo, usuarios).
- **ExpensesDialog.jsx**: formulario con descripción, importe, categoría, método de pago, proveedor, URL de recibo.
- **ExpensesFiltersForm.jsx**: filtros de descripción/categoría (el schema cliente solo declara `description` y `category`).

### Utils

- `schema.js`: `ExpenseSchema` Zod (`description` min1, `total` preprocess string→number >0, `category` min1, `paymentMethod?`, `providerId?` string, `receiptUrl?` URL ≤200 o `''`, `.passthrough()`); `ExpensesFiltersSchema` (`description?`, `category?`).
- `enums.js`: categorías de gasto y métodos de pago.
- `index.js`: re-exports.

---

## 9. Modelo de Datos

### `expenses` (schema.prisma:944-965)

| Columna         | Tipo            | Constraints / default                                      |
| --------------- | --------------- | ---------------------------------------------------------- |
| `id`            | Int             | PK autoincrement                                           |
| `description`   | String          |                                                            |
| `total`         | Decimal         | Decimal(18,2)                                              |
| `createdBy`     | Int             | FK → users.id                                              |
| `updatedBy`     | Int?            | FK → users.id                                              |
| `createdOn`     | DateTime        | Timestamp(3)                                               |
| `updatedOn`     | DateTime?       | Timestamp(3)                                               |
| `category`      | expenseCategory |                                                            |
| `paymentMethod` | paymentMethod?  |                                                            |
| `providerId`    | Int?            | FK → productProviders.id (`onDelete: Restrict`) — indexado |
| `receiptUrl`    | String?         | VarChar(2048)                                              |

### Enums

`expenseCategory` (schema.prisma:970-986): `RENTAL`, `UTILITIES`, `SALARIES`, `SUPPLIES`, `TRANSPORT`, `MAINTENANCE`, `MARKETING`, `SOFTWARE`, `PROFESSIONAL_SERVICES`, `TAXES`, `BANK_FEES`, `TRAVEL`, `TRAINING`, `OTHER`.
`paymentMethod` (compartido): `CASH`, `CARD`, `TRANSFER`, `OTHER`.

### Relaciones

`expenses` N:1 `users` (`userExpenseCreated`/`Updated`), N:1 opcional `productProviders` (`expenseProvider`).

---

## 10. Contratos de API

Base `/api/v1` · Auth Bearer · CSRF en mutaciones. Roles: ADMIN, MANAGER.

### `GET /expenses`

Query (whitelist): `description?`, `category?`, `paymentMethod?`, `providerId?`, `fromDate?`, `toDate?`, `minTotal?`, `maxTotal?`, `page?`, `limit?`.
`200` → `{ dataList: [gasto + usuarios + proveedor], total }`.

### `POST /expenses`

Body `expenseCreateSchema`. `201` · `400` (Joi o proveedor inexistente) · `401` · `403`.

### `PATCH /expenses/:id`

Body parcial `expenseUpdateSchema`. `200` · `400` · `401` · `403` · `404`/`500` (P2025 no mapeado).

### `DELETE /expenses/:id`

`200` · `401` · `403` · `404`/`500`.

---

## 11. Validación

### Joi (Server) — `schemas/expenses.joi.ts`

`allowUnknown:false`; create con todos los enums y longitudes; update `.min(1)`; filtros con rangos y coherencia `toDate ≥ fromDate`, `maxTotal ≥ minTotal`.

### Zod (Client) — `utils/schema.js`

`total` > 0; `receiptUrl` URL válida o vacío; enums por `category`/`paymentMethod`. `providerId` se maneja como string en el form y se adapta a número.

**Mismatches conocidos:**

- El filtro cliente solo define `description` y `category`, aunque el servidor admite más filtros (método, proveedor, fechas, importe) — el `ExpensesFiltersForm` no los expone todos.
- `providerId` vacío: el cliente debe convertir `''` → `null`/omitir; el servidor acepta `''`/`null` en create/update.

---

## 12. Seguridad

**Limpio (verificado):**

- Auth: `router.use(verifyToken)`.
- Authz: RBAC por endpoint; solo ADMIN/MANAGER; permisos específicos de gastos; fail-closed.
- `createdBy`/`updatedBy` desde JWT.
- Prisma parametrizado (`$queryRaw` con filtros seguros); proveedor validado antes de conectar (evita FK error).
- Path param validado (`validatePathParam`).
- `receiptUrl` restringido a http/https (evita `javascript:`/`data:`).

**Hallazgos:**

- **[LOW] A01** — bypass admin en `verifyRole.ts` por `isAdmin`/`roleId===1`/`jwtId===1`.
- **[MEDIUM] A04** — rate limiter general no registrado.
- **[LOW] A01** — borrado físico sin auditoría; P2025/P2003 no mapeados.
- **[LOW] A03** — `receiptUrl` es URL externa; el cliente la renderiza como enlace (verificar `rel=noopener noreferrer` en el datatable).

---

## 13. Bugs y Deuda Técnica (estado real)

### CRITICAL / HIGH

Ninguno identificado.

### MEDIUM

- **M-1** `[correctness]` — `expenseFiltersSchema` define filtros de fecha (`fromDate`/`toDate`) y de importe (`minTotal`/`maxTotal`) con `Joi.date().iso()`, pero el DAO/handlers deben mapearlos a `createdOn` y `total`; verificar que el controller/service los pasen completos (el JSDoc habla de `startDate`/`endDate`). Si no se pasan, los filtros se ignoran silenciosamente.
- **M-2** `[design]` — `ExpensesFiltersSchema` cliente solo declara `description`/`category`; la UI no ofrece filtros de método/fechas/importe/proveedor pese a que el backend los soporta.
- **M-3** `[correctness]` — `PATCH /:id` y `DELETE /:id`: P2025 (id inexistente) no se mapea a 404 (respuesta 500).
- **M-4** `[domain:invariant]` — `total` no se valida como `Decimal` con precisión en el DAO; Joi exige 2 decimales, pero el cliente usa `parseFloat` libre (un monto con >2 decimales debería redondearse o rechazarse en el servidor; Joi `precision(2)` lo convierte, no rechaza).
- **M-5** `[domain:audit]` — delete físico sin trazabilidad y sin restricción por estado.

### LOW / NIT

- **LOW** — `controller.ts` conserva `// console.log(...)` comentados.
- **LOW** — `category` en filtros es `string` libre (no enum), a diferencia de create/update.
- **LOW** — `service.ts`: guard `take <= 0` inalcanzable.
- **LOW** — `schema.js`: `.passthrough().passthrough()` duplicado.
- **NIT** — `ExpensesDatatable` con snapshot; sin tests de `ExpensesDialog`/`ExpensesFiltersForm`.

### Reglas de negocio (invariantes)

| #   | Regla                               | Cumple?                                            |
| --- | ----------------------------------- | -------------------------------------------------- |
| R1  | `total` > 0 con 2 decimales         | ✅ Joi `precision(2)`; ⚠️ parseFloat cliente (M-4) |
| R2  | `category` en enum de 14 valores    | ✅ Joi + BD                                        |
| R3  | `paymentMethod` en enum o nulo      | ✅ Joi + BD                                        |
| R4  | `providerId` existe si se envía     | ✅ service (`400`)                                 |
| R5  | No borrar proveedor con gastos      | ✅ FK Restrict                                     |
| R6  | `receiptUrl` http/https ≤2048       | ✅ Joi + Zod                                       |
| R7  | `createdBy`/`updatedBy` desde token | ✅ controller/service                              |
| R8  | Filtros de fecha/importe funcionan  | ❌/⚠️ verificar mapeo (M-1)                        |
| R9  | PATCH/DELETE inexistente → 404      | ❌ P2025 sin mapear (M-3)                          |
| R10 | Borrado con trazabilidad            | ❌ delete físico                                   |

---

## 14. Cobertura y Tests

- **Server**: `tests/integration/expenses/expenses-payment-supplier.integration.test.ts`.
- **Client**: `schema.test.js`, `schema.unit.test.js`, `ExpensesDatatable.ui.test.jsx` (+ snapshot).
- **E2E**: sin spec propia.

---

## 15. Seguridad y Permisos (detalle)

Permisos seedeados: `canViewExpense`, `canCreateExpense`, `canEditExpense`, `canDeleteExpense`. Roles: `ADMIN`, `MANAGER` (USER no). `verifyRole`: ADMIN bypass; no-admin requiere rol + permiso (fail-closed). Sin gating de permisos en frontend.

---

## 16. Glosario

| Término             | Definición                                              |
| ------------------- | ------------------------------------------------------- |
| **expense**         | Gasto operativo con importe, categoría y método de pago |
| **expenseCategory** | Enum de 14 categorías contables de gasto                |
| **paymentMethod**   | CASH / CARD / TRANSFER / OTHER                          |
| **receiptUrl**      | URL de evidencia del pago (sin subida de archivo en v1) |
| **providerId**      | Proveedor opcional (`productProviders`)                 |

---

## 17. Apéndices

### Archivos

```
SERVER: types.ts, dao.ts, service.ts, controller.ts, routes.ts,
        schemas/expenses.joi.ts
CLIENT: api/expensesApi.js, pages/Expenses.jsx,
        ExpensesDatatable.jsx (+ .ui.test + snapshot), ExpensesDialog.jsx,
        ExpensesFiltersForm.jsx, utils/{schema.js,enums.js,index.js} + tests
```

### Middleware Stack (global, app.ts)

`helmet` → `permissions-policy` → `express.urlencoded` → `express.json` → `cookieParser` → `cors` → `telemetry` → `csrfConditional` en `/api/v1` → rutas → 404 → `sentry` → `errorHandler`. Router de expenses: `verifyToken` global + RBAC/Joi por ruta.

### Referencias

- `docs/application-context.md` §4, §8
- `apps/server/prisma/schema.prisma:944-986`
- `apps/server/src/modules/providers/`
