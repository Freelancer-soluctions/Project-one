# Módulo: Users (Usuarios y RBAC) — Server + Client

> Documentación técnica **actualizada** del módulo **Users**.
> arc42 / C4 / IEEE 1016 · End-to-end (frontend → backend).
> Backend: `apps/server/src/modules/users/` (TypeScript). Client: `apps/client/src/modules/users/`.
> **Estado real**: listado/roles/status/permisos operativos; creación/edición con gaps de hash y autoría (ver §13). Última revisión: 2026-12-28.

---

## 1. Metadatos

| Campo            | Valor                                                                   |
| ---------------- | ----------------------------------------------------------------------- |
| **Módulo**       | `users`                                                                 |
| **Estado real**  | CRUD + catálogos + matriz de permisos; gaps de password/auditoría       |
| **Path Server**  | `apps/server/src/modules/users/` (`.ts`)                                |
| **Path Client**  | `apps/client/src/modules/users/` (`.jsx`, `.js`)                        |
| **Base URL API** | `/api/v1/users`                                                         |
| **Mounted at**   | `apps/server/src/routes/v1/index.ts:55` → `router.use('/users', users)` |

---

## 2. Introducción y Objetivos

Administración de **usuarios del sistema** con rol (`roles`), estado (`userStatus`), datos personales y **permisos RBAC granulares por usuario** (`userPermits` ↔ `permissions`). Roles: ADMIN (C01, bypass), USER (C02, default), MANAGER (C03).

**Funcionalidades previstas:**

- Listado paginado con filtros `name`, `email`, `status`.
- Alta y edición parcial de usuario (incluye asignación de permisos).
- Borrado de usuario.
- Catálogos: estados (`userStatus`), roles (`roles`), usuarios por estado.
- Matriz de permisos: catálogo `permissions` con marca `assigned` para el usuario autenticado (`GET /users/permits`).

**Funcionalidades operativas hoy:** las anteriores, con creación sin hash de password y edición con `lastUpdatedBy` incorrecto (§13).

---

## 3. Contexto y Alcance

```
[Admin/Manager] ──JWT+CSRF──▶ users ──▶ /api/v1/users
                                    ├── N:1 ──▶ roles (roleId)
                                    ├── N:1 ──▶ userStatus (statusId)
                                    ├── 1:N ──▶ userPermits ──▶ permissions
                                    └── 1:N ──▶ refreshToken / entidades de negocio
```

**In-Scope**: CRUD de usuarios, roles/estados, asignación de permisos por usuario, filtros, paginación, RBAC.
**Out-of-Scope**: login/refresh (vive en `auth`), gestión del catálogo de permisos (seeded), herencia rol→permiso (`rolePermits` comentado en schema).

---

## 4. Restricciones

| ID   | Restricción                                                                |
| ---- | -------------------------------------------------------------------------- |
| C-01 | PostgreSQL + Prisma ORM (listado con `$queryRaw`)                          |
| C-02 | Express + React + RTK Query                                                |
| C-03 | `verifyToken` en todo el router                                            |
| C-04 | Roles permitidos: ADMIN, MANAGER + permisos `can*User`                     |
| C-05 | Permisos asignados por usuario (`userPermits`), no por rol                 |
| C-06 | `email` UNIQUE; `socialSecurity`/`zipcode`/`telephone` con longitud máxima |
| C-07 | Paginación con `getSafePagination` (cap 100)                               |
| C-08 | Campos sensibles descifrados con `decryptResults` tras la query            |

---

## 5. Stack Tecnológico

Express, Prisma (`$queryRaw`, `findMany`, `findUnique`, `create`, `update`, `delete`), PostgreSQL, Joi, React, RTK Query, React Hook Form + Zod, react-i18next, shadcn/ui.

---

## 6. Arquitectura del Módulo

```
apps/server/src/modules/users/
├── constants/users.ts           # constantes del módulo
├── types.ts                     # User, Role, UserFilters, UserCreateData, etc.
├── dao.ts                       # listado raw + count, catálogos, create/update/delete, helpers auth
├── service.ts                   # paginación, create/patch/delete, catálogos, permisos
├── controller.ts                # 8 handlers
├── routes.ts                    # 7 rutas registradas (DELETE duplicado) + RBAC + Joi
└── schemas/users.joi.ts         # userFiltersSchema, userCreateSchema, userUpdateSchema, byStatusCode, Role…

apps/client/src/modules/users/
├── api/usersApi.js              # endpoints RTK Query, tag 'Users'
├── pages/Users.jsx              # listado
├── pages/UsersForm.jsx          # alta/edición + permisos
├── components/
│   ├── UsersDatatable.jsx
│   ├── UsersFiltersForm.jsx
│   ├── UsersDialog.jsx
│   └── UsersBasicInfo.jsx       # 646 LOC (formulario + matriz permisos)
├── constants/users.js
└── utils/schema.js              # UserSchema, UsersFiltersSchema
```

---

## 7. Building Blocks — Server

### Router (routes.ts)

Middleware global: `router.use(verifyToken)`. Todos los endpoints exigen roles `ADMIN`/`MANAGER` + permiso `canViewUser`/`canCreateUser`/`canEditUser`/`canDeleteUser`.

| Método | Ruta          | Middlewares                                                                   | Handler             |
| ------ | ------------- | ----------------------------------------------------------------------------- | ------------------- |
| GET    | `/`           | RBAC `canViewUser` → `validateQueryParams(userFiltersSchema)`                 | `getAllUsers`       |
| GET    | `/permits`    | RBAC `canViewUser`                                                            | `getAllUserPermits` |
| POST   | `/`           | RBAC `canCreateUser` → `validateSchema(userCreateSchema)`                     | `createUser`        |
| PATCH  | `/:id`        | RBAC `canEditUser` → `validatePathParam` → `validateSchema(userUpdateSchema)` | `patchUserById`     |
| DELETE | `/:id`        | RBAC `canDeleteUser` → `validatePathParam`                                    | `deleteUserById`    |
| DELETE | `/:id`        | **duplicado** (mismo path/middleware; nunca se alcanza)                       | `deleteUserById`    |
| GET    | `/status`     | RBAC `canViewUser`                                                            | `getAllUsersStatus` |
| GET    | `/roles`      | RBAC `canViewUser`                                                            | `getAllUsersRoles`  |
| GET    | `/by-status/` | RBAC `canViewUser` → `validateQueryParams(byStatusCode)`                      | `getUsersByStatus`  |

### Controller (controller.ts)

- `getAllUsers(req.safeQuery)` → `200 { dataList, total }`.
- `getAllUserPermits`: usa `req.userId` (usuario autenticado), no un id de ruta.
- `getUsersByStatus(req.safeQuery.statusCode)` → `[{ id, label }]`.
- `getAllUsersStatus` / `getAllUsersRoles` → catálogos.
- `createUser`: inyecta `lastUpdatedBy: req.userId` y llama al service.
- `patchUserById(id, body)` → `200` usuario actualizado.
- `deleteUserById(id)` → `200 { message }`.

### Service (service.ts)

- `getAllUsers(filters)`: `getSafePagination`, guard `take > 0`, DAO.
- `getUsersByStatus(status)`: mapea `name → label`.
- `getAllUserPermits(id)`: cruza catálogo `permissions` con `user.permits` y agrega `assigned`.
- `createUser(data)`: añade `lastUpdatedOn = new Date()` y delega (no hashea password, ver §13).
- `patchUserById(id, data)`: añade `lastUpdatedBy = Number(id)` (**bug**, ver §13) y `lastUpdatedOn`; delega.
- `deleteUserById(id)`: borrado físico.
- `getUserRoleByCode` / `getUserRoleByUserId`: usados por `auth` y `verifyRole`.

### DAO (dao.ts)

- `getAllUsers(filters, take, skip)`: `$queryRaw` con joins a `users` (lastUpdatedBy), `userStatus` y `roles`; filtros `name ILIKE`, `email ILIKE`, `status.code`; `ORDER BY startDate DESC`; `decryptResults(users)`; `count` separado con Prisma `where` (`contains mode insensitive` y `userStatus.code`).
- `getUserRoleByUserId`: `findUnique` con `roles` y `permits` (usado por `verifyRole`).
- `getAllUserPermits(userId)`: `permissions.findMany` + `users.findUnique` con `permits`.
- Catálogos: `userStatus.findMany`, `roles.findMany`, `users.findMany` por estado.
- Escritura: `createUser` (unchecked con FK escalares), `updateUserById` (scalars + relations), `deleteUserById` (delete físico).
- Helpers auth: `getUserByEmail`, `getUserRegisteredByEmail`, `getUserRoleByCode`.

### Tipos (types.ts)

`User`, `Role`, `UserFilters`, `UserServiceResult`, `UserSelectOption`, `UserStatusRow`, `PermissionOption`, `PermissionWithAssignment`, `UserWithDetails`, `UserWithRoleAndPermits`, `CreateUserInput`, `UpdateUserInput`, `UserCreateData`, `UserDaoFilters`.

### Validación Joi (schemas/users.joi.ts)

```ts
userFiltersSchema: name (≤100 allow ''), email (email allow ''), status (allow ''),
                   limit (1..100), page (1..1000)
userCreateSchema:  name (≤100 req), email (req), address, birthday (date req), city,
                   isAdmin (default false), picture, document, roleId (req),
                   socialSecurity (≤9 req), startDate (req), state, statusId (req),
                   telephone (≤15 req), zipcode (≤9 req), permissions (int[])
userUpdateSchema:  todo opcional (+ password, isManager, accessNews, accessConfiguration,
                   notesCreated/notesClosed/newsCreated/newsClosed)
byStatusCode:      statusCode (len 3 allow '')
Role / RoleUpdate / RoleArray / UserStatus (esquemas de catálogo)
```

---

## 8. Building Blocks — Client

### RTK Query (api/usersApi.js)

Endpoints (tag `Users`): `getAllUsers` (`GET /users`), `getUsersByStatus` (`GET /users/by-status/`), `getAllUsersStatus` (`GET /users/status`), `getAllUsersRoles` (`GET /users/roles`), `getAllUserPermits` (`GET /users/permits`), `createUser` (`POST /users/`), `updateUserById` (`PATCH /users/:id`), `deleteUserById` (`DELETE /users/:id`). Base `axiosPrivateBaseQuery`.

### Páginas y componentes

- **pages/Users.jsx**: listado con `useLazyGetAllUsersQuery`, catálogos `status`/`roles`, búsqueda y paginación, apertura de diálogo de alta/edición.
- **pages/UsersForm.jsx**: formulario de alta/edición con `useUpdateUserByIdMutation`, `useDeleteUserByIdMutation`, catálogos y `useGetAllUserPermitsQuery`.
- **UsersDatatable.jsx**: columnas de usuario (estado, rol, datos) con row-click → editar.
- **UsersFiltersForm.jsx**: filtros `name`, `email`, `status`.
- **UsersDialog.jsx**: contenedor del formulario.
- **UsersBasicInfo.jsx** (646 LOC): formulario completo + selección de rol/estado + matriz de permisos.

### Utils

- `schema.js`: `UserSchema` (`{ user: { name, email, telephone, address, birthday, startDate, socialSecurity 9..9, zipcode 5..9, state, city, isAdmin, picture, document, status, roles }, permissions: permissionSchema[] }`) y `UsersFiltersSchema`.
- `constants/users.js`: constantes de presentación.

---

## 9. Modelo de Datos

### `users` (schema.prisma:11-90)

`id` PK, `name` VarChar(100), `email` UNIQUE VarChar(254), `password` VarChar(100), `address`?, `birthday`, `city?` VarChar(35), `isAdmin?` default false, `picture?`, `document?` VarChar(128), `lastUpdatedBy` Int, `lastUpdatedOn?`, `roleId` FK roles, `socialSecurity` VarChar(128), `startDate`, `state` VarChar(50), `statusId` FK userStatus, `telephone` VarChar(15), `zipcode` VarChar(9). Relaciones inversas con casi todos los módulos de negocio (auditoría `createdBy`/`updatedBy`) y `refreshTokens`, `permits`, `favoriteNotes`, `mentionedAs/By`, `attendees`, `registrationLogsChanged`.

### `roles` (120-126)

`id`, `code` UNIQUE VarChar(3) (C01/C02/C03), `description` UNIQUE VarChar(50).

### `permissions` (102-107) y `userPermits` (128-136)

`permissions`: `id`, `code` UNIQUE VarChar(50), `description` VarChar(100). `userPermits`: `id`, `userId` FK, `permissionId` FK, `@@unique([userId, permissionId])`. `rolePermits` está **comentado** (sin herencia rol→permiso).

### `userStatus` (138-144)

`id`, `code` UNIQUE VarChar(3), `description` UNIQUE VarChar(8).

### `refreshToken` (92-100)

Relación 1:N con `users` (`userId`, `token` UNIQUE, `revoked`, `issuedAt`, `revokedAt?`).

---

## 10. Contratos de API

Base `/api/v1` · Auth Bearer · CSRF en mutaciones.

### `GET /users`

Query (whitelist): `name?` (≤100), `email?`, `status?` (código), `page?` 1..1000, `limit?` 1..100 (default 20).
`200` → `{ dataList: [usuario + lastUpdatedByName, statusDescription, statusCode, statusId, roleDescription, roleCode, roleId], total }`.

### `GET /users/permits`

Sin params. `200` → `[{ id, code, description, assigned }]` del usuario autenticado (`req.userId`).

### `POST /users`

Body `userCreateSchema` (ver §7). `201` → usuario con `roles`, `userStatus`, `permits` · `400` · `401` · `403` · `500`.
**Nota**: `password` no está en `userCreateSchema`; el DAO lo exige (`data.password`) → ver §13.

### `PATCH /users/:id`

Path numérico. Body parcial `userUpdateSchema`. `200` → usuario actualizado · `400` · `401` · `403` · `404`/`204`.

### `DELETE /users/:id`

Path numérico. `200` → `{ message: 'User deleted successfully' }` · `401` · `403` · `404`.

### `GET /users/status` · `GET /users/roles`

`200` → listas de catálogo.

### `GET /users/by-status/?statusCode=XXX`

`statusCode` 3 chars. `200` → `[{ id, label }]`.

---

## 11. Validación

### Joi (Server)

`userFiltersSchema`, `userCreateSchema`, `userUpdateSchema`, `byStatusCode` como en §7. `allowUnknown:false` (whitelist estricta).

### Zod (Client)

`UserSchema` (ver §8): exige `status` y `roles` como objetos con `id`; `socialSecurity` exactamente 9; `zipcode` 5..9. `.passthrough()` dentro de `user`.

**Mismatches conocidos:**

- El cliente usa `status`/`roles` como objetos; el API recibe `statusId`/`roleId` (y Joi no acepta `status`/`roles` → si se envían, 400). El formulario debe mapear.
- `userCreateSchema` no incluye `password`; el modelo/DAO sí lo requiere (C-1).

---

## 12. Seguridad

**Limpio (verificado):**

- Auth: `verifyToken` global en el router.
- Authz: RBAC por endpoint (`canViewUser`, `canCreateUser`, `canEditUser`, `canDeleteUser`); solo ADMIN/MANAGER; fail-closed.
- SQL: `$queryRaw` con `Prisma.sql` parametrizado.
- Path param validado (`validatePathParam`).
- Paginación acotada.
- Descifrado de campos sensibles con `decryptResults` en el listado.

**Hallazgos:**

- **[HIGH] A02** — `service.createUser` no hashea `password` y el esquema no lo valida; `dao.createUser` asume "password is pre-hashed". Si el campo llega, se guarda tal cual (texto plano). `PATCH` tampoco hashea. Ver §13.
- **[MEDIUM] A09** — `controller.getUsersByStatus`: `console.log('STATUSCODE', statusCode)` y `console.log('result', data)`.
- **[MEDIUM] A01** — `service.patchUserById`: `lastUpdatedBy = Number(id)` usa el id del **usuario editado**, no el del actor (`req.userId`), falseando la auditoría. Ver §13.
- **[LOW] A01** — `verifyRole.ts`: bypass ADMIN por `roleId === 1` / `jwtId === 1` / `isAdmin` además del código C01.
- **[MEDIUM] A04** — rate limiter general no registrado.

---

## 13. Bugs y Deuda Técnica (estado real)

### CRITICAL (bloqueantes)

Ninguno que bloquee el uso del módulo (login/CRUD/listado), pero ver C-1/H-1 abajo.

### HIGH

**H-1 — POST /users no puede crear un usuario válido** `[correctness]`
`userCreateSchema` no incluye `password`; `dao.createUser` escribe `password: data.password` y el modelo `users.password` es `NOT NULL`. Con el body validado, Prisma falla (o el campo está `undefined`). El JSDoc del service admite "gap preexistente de POST /users".
**Fix:** añadir `password` al schema (6..16, igual que auth), hashearlo con `encryptPassword` (await) y no aceptarlo en `PATCH` sin el mismo tratamiento.

**H-2 — Auditoría de edición falsa** `[domain:audit]`
`service.patchUserById`: `lastUpdatedBy: Number(id)` usa el id del registro objetivo. Debe ser el actor (`req.userId`); el controller no lo pasa hoy.
**Fix:** pasar `req.userId` al service y guardarlo en `lastUpdatedBy`.

### MEDIUM

- **M-1** `[correctness]` — `routes.ts`: `DELETE /:id` registrado dos veces (segundo inalcanzable); eliminar el duplicado y su JSDoc (que además se titula "Delete").
- **M-2** `[domain:invariant]` — `userUpdateSchema` incluye `password` en claro sin validación de fuerza ni hash en el update.
- **M-3** `[design]` — Sin endpoint para asignar/revocar permisos fuera de PATCH de usuario; la matriz de permisos del cliente depende de `PATCH /users/:id` con el array `permissions` (semántica de reemplazo total, no incremental; verificar).
- **M-4** `[correctness]` — `GET /users/permits` devuelve solo los permisos del usuario autenticado (`req.userId`), mientras el cliente `UsersForm` lo usa para editar permisos de otros usuarios → la matriz mostrada no corresponde al usuario objetivo.
- **M-5** `[domain:audit]` — Delete físico de usuario sin soft-delete ni log (posible validación por FKs RESTRICT de entidades de negocio).

### LOW / NIT

- **LOW** — `dao.ts`: listado SQL vs `count` duplican filtros (riesgo de drift).
- **LOW** — `service.createUser`: `lastUpdatedOn` se pasa al DAO y éste lo sobrescribe con `new Date()` (redundante).
- **LOW** — `getAllUsers` ordena por `startDate DESC` sin índice explícito.
- **NIT** — `usersApi.js`: comentarios "Indica que este endpoint usa el tag 'Notes'" (copiados de notes).
- **NIT** — `routes.ts`: JSDoc swagger duplicado para DELETE y referencias `BodyUserCreateUpdate` no definidas en el snippet local.
- **NIT** — `constants/users.ts` y `client/constants/users.js` muy pequeños (posible consolidación).

### Reglas de negocio (invariantes)

| #   | Regla                                            | Cumple?                                |
| --- | ------------------------------------------------ | -------------------------------------- |
| R1  | Email único                                      | ✅ UNIQUE en BD                        |
| R2  | Password persistido como hash bcrypt             | ❌ create/update no hashean (H-1, M-2) |
| R3  | `userPermits` único por `(userId, permissionId)` | ✅ `@@unique`                          |
| R4  | Permisos por usuario, sin herencia de rol        | ✅ `rolePermits` comentado             |
| R5  | ADMIN bypass en autorización                     | ✅ `verifyRole` (y en exceso, §12)     |
| R6  | `lastUpdatedBy` = actor que edita                | ❌ usa id del editado (H-2)            |
| R7  | `createdBy/createdAt` no existen en users        | N/A (solo `lastUpdated*`)              |
| R8  | Paginación acotada                               | ✅ `getSafePagination`                 |
| R9  | Borrado deja trazabilidad                        | ❌ delete físico                       |

---

## 14. Cobertura y Tests

- **Server**: `apps/server/tests/smoke/auth.smoke.test.ts` (indirecto), `apps/server/tests/orphans/users-path-param-validation.test.ts`, `tests/integration/security-functional/authorization-matrix.integration.test.ts`. No hay tests unitarios de `users/service.ts` ni `users/dao.ts`.
- **Client**: `UsersDatatable.ui.test.jsx` (+ snapshot). Sin tests de `UsersBasicInfo`, `UsersFiltersForm`, `UsersForm`.
- **E2E**: sin spec propia.

---

## 15. Seguridad y Permisos (detalle)

Permisos seedeados: `canViewUser`, `canCreateUser`, `canEditUser`, `canDeleteUser` (`prisma/seed.ts:103` y siguientes). Roles admitidos: `ADMIN`, `MANAGER` (USER no). Los permisos RBAC son por usuario (`userPermits`); el catálogo activo tiene 82 códigos, 90 sembrados en BD. `verifyRole` resuelve rol+permisos del usuario desde BD (`getUserRoleByUserId`) y hace bypass ADMIN; no-admin debe tener rol permitido Y ≥1 permiso (fail-closed). El frontend no tiene gating de permisos (solo `isAuth`).

---

## 16. Glosario

| Término           | Definición                                                |
| ----------------- | --------------------------------------------------------- |
| **userPermits**   | Tabla de asignación usuario ↔ permiso RBAC (sin herencia) |
| **roles**         | Catálogo C01 ADMIN / C02 USER / C03 MANAGER               |
| **userStatus**    | Catálogo de estados de usuario (código 3 chars)           |
| **permits**       | Relación inversa `users.permits` → `userPermits`          |
| **isAdmin**       | Flag legacy de usuario (bypass en `verifyRole`)           |
| **lastUpdatedBy** | Usuario que realizó la última edición                     |

---

## 17. Apéndices

### Archivos (LOC)

```
SERVER: types.ts (176), dao.ts (450), service.ts (188), controller.ts (145),
        routes.ts (392), schemas/users.joi.ts (138), constants/users.ts
CLIENT: api/usersApi.js (111), pages/Users.jsx (122), pages/UsersForm.jsx (230),
        UsersDatatable.jsx (109), UsersFiltersForm.jsx (185), UsersDialog.jsx (458),
        UsersBasicInfo.jsx (646), constants/users.js (4), utils/schema.js (78)
```

### Middleware Stack (global, app.ts)

`helmet` → `permissions-policy` → `express.urlencoded` → `express.json` → `cookieParser` → `cors` → `telemetry` → `csrfConditional` en `/api/v1` → rutas → 404 → `sentry` → `errorHandler`. Router de users: `verifyToken` global + RBAC/Joi por ruta.

### Referencias

- `docs/architecture/rbac-system.md`
- `docs/application-context.md` §2, §7.3
- `apps/server/prisma/schema.prisma:11-145`
- `apps/server/src/middleware/verifyRole.ts`
- `apps/server/prisma/seed.ts` (permisos y roles)
