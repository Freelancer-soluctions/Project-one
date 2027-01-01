# Módulo: Auth (Autenticación) — Server + Client

> Documentación técnica **actualizada** del módulo **Auth**.
> arc42 / C4 / IEEE 1016 · End-to-end (frontend → backend).
> Backend: `apps/server/src/modules/auth/` (TypeScript). Client: `apps/client/src/modules/auth/`.
> **Estado real**: login/session/refresh operativos con hallazgos; signup roto en persistencia (ver §13). Última revisión: 2026-12-28.

---

## 1. Metadatos

| Campo            | Valor                                                                 |
| ---------------- | --------------------------------------------------------------------- |
| **Módulo**       | `auth`                                                                |
| **Estado real**  | Login operativo · Refresh con rotación · Signup bloqueado (C-1, H-2)  |
| **Path Server**  | `apps/server/src/modules/auth/` (`.ts`)                               |
| **Path Client**  | `apps/client/src/modules/auth/` (`.jsx`, `.js`)                       |
| **Base URL API** | `/api/v1/auth`                                                        |
| **Mounted at**   | `apps/server/src/routes/v1/index.ts:32` → `router.use('/auth', auth)` |

---

## 2. Introducción y Objetivos

Autenticación de usuarios con **JWT de acceso** (sessionStorage), **refresh token opaco** en cookie httpOnly con **rotación** y detección de reuso, **CSRF token** en cookie legible y token de sesión mínimo.

**Funcionalidades previstas:**

- Registro de usuario (`POST /auth/signup`) con rol USER por defecto.
- Inicio de sesión (`POST /auth/signin`) con access token + refresh token + CSRF.
- Consulta de sesión actual (`GET /auth/session`).
- Rotación de refresh token (`POST /auth/refresh-token`) y revocación masiva ante reuso.
- Logout (`authController.logOut` + `authService.logout`).

**Funcionalidades realmente operativas hoy:** signin, session, refresh-token (con CSRF). Logout existe en controller/service pero **no está montado**; signup tiene bugs bloqueantes (§13).

---

## 3. Contexto y Alcance

```
[Cliente React] ──POST /signin──▶ auth ──users/roles──▶ PostgreSQL
      │                              ├──refreshToken (rotación)
      │◀─ accessToken (body) ────────┤──cookie jwt (httpOnly)
      │◀─ csrfToken (cookie) ────────┘
      └──Bearer accessToken──▶ verifyToken ──▶ resto de módulos
```

**In-Scope**: signup, signin, session, refresh, logout (lógica), cookies, hash bcrypt, emisión JWT/CSRF.
**Out-of-Scope**: cambio de contraseña y recuperación (rutas comentadas), MFA, OAuth, verificación de email.

---

## 4. Restricciones

| ID   | Restricción                                                              |
| ---- | ------------------------------------------------------------------------ |
| C-01 | PostgreSQL + Prisma ORM                                                  |
| C-02 | Express + React + Redux Toolkit                                          |
| C-03 | JWT HS256 firmado con `SECRETKEY` (issuer `mi-api`, audience `mi-front`) |
| C-04 | Refresh token opaco persistido en `refreshToken`, rotado en cada uso     |
| C-05 | Password bcrypt con coste mínimo 12 (`Math.max(12, BCRYPTSALT)`)         |
| C-06 | Password 6..16 chars (Joi + Zod)                                         |
| C-07 | Login y refresh con rate limit (`loginLimiter`, `refreshTokenLimiter`)   |
| C-08 | CSRF obligatorio en refresh (`verifyCsrf`)                               |

---

## 5. Stack Tecnológico

Express, Prisma, PostgreSQL, `jsonwebtoken`, `bcrypt`, `zxcvbn`, cookies (`cookie-parser`), React, Redux Toolkit (`createAsyncThunk`), React Hook Form + Zod, react-router, react-i18next, shadcn/ui.

---

## 6. Arquitectura del Módulo

```
apps/server/src/modules/auth/
├── types.ts              # contratos (AuthUserRecord, SignInResult, etc.)
├── dao.ts                # signUp, signIn, session, storeRefreshToken, findByToken, revoke*
├── service.ts            # signUp, signIn, session, refreshToken, logout
├── controller.ts         # signUp, signIn, session, refreshToken, logOut (no montado), changePassword (stub)
├── routes.ts             # 4 rutas activas; change-password/forgot-password comentadas
└── schemas/auth.joi.ts   # SignInSchema, SignUpSchema

apps/client/src/modules/auth/
├── api/authAPI.js        # SignInApi, SignUpApi, RefreshTokenApi (axiosPublic)
├── slice/authSlice.js    # signInFetch, refreshTokenFecth, logout, isAuth/user
├── pages/SignIn.jsx, SignUp.jsx
├── components/SignInForm.jsx, SignUpForm.jsx, AuthFooter.jsx, AuthWelcomeMessage.jsx
└── utils/schema.js       # signInSchema, signUpSchema (Zod)
```

---

## 7. Building Blocks — Server

### Router (routes.ts)

| Método | Ruta             | Middlewares                                     | Handler        |
| ------ | ---------------- | ----------------------------------------------- | -------------- |
| POST   | `/signup`        | `validateSchema(SignUpSchema)`                  | `signUp`       |
| POST   | `/signin`        | `loginLimiter` → `validateSchema(SignInSchema)` | `signIn`       |
| GET    | `/session`       | `verifyToken`                                   | `session`      |
| POST   | `/refresh-token` | `refreshTokenLimiter` → `verifyCsrf`            | `refreshToken` |

`logOut` no tiene ruta; `changePassword` y `forgotPassword` están comentadas.

### Controller (controller.ts)

- `signUp(req.body)` → `globalResponse(res, 201, user)`.
- `signIn`: setea cookie `jwt` (httpOnly, secure:true, sameSite:none, 24h) y `csrfToken` (httpOnly:false); borra `refreshToken`/`csrfToken` del body; `200`.
- `session(req.userId)` → `{ user: { name, picture, role, id } }`.
- `refreshToken(req.cookies)`: setea cookies nuevas y devuelve `{ accessToken }`; `200`.
- `logOut(req.cookies)`: revoca refresh, limpia cookie `jwt`; `200` (no montado).

### Service (service.ts)

- `signUp(user)`: obtiene rol `ROLESCODES.USER`, valida fuerza con zxcvbn (score ≥ 3), cifra password (sin `await`, ver C-1), verifica email duplicado y crea vía `authDao.signUp`, emite access token `{ id, rol }`.
- `signIn(user, req)`: busca usuario por email con `roles`; `comparePassword`; emite access token `{ id, rol }`, refresh opaco persistido (`issuedAt: Date.now()`), CSRF; loguea login.
- `session(id)`: usuario con relación `roles`; 400 si no existe.
- `refreshToken(cookies, req)`: valida cookie `jwt`; busca en `refreshToken`; si no existe o está revocado → revoca todos los tokens del usuario y `403`; si OK → revoca el antiguo, guarda uno nuevo y emite access token `{ id }` + CSRF.
- `logout(cookies)`: revoca el refresh token si existe y no está revocado; retorna `true`.

### DAO (dao.ts)

- Genéricos: `signUp` (`createRow('users')`), `signIn` / `session` / `getUserById` (`getOneRow` con `include: { roles }`).
- `refreshToken` table: `storeRefreshToken`, `findByToken`, `revokeRefreshToken`, `revokeAllRefreshTojeForUser`.
- Helpers de `users/dao`: `getUserRegisteredByEmail`, `getUserRoleByCode`.

### Tipos (types.ts)

`RefreshTokenRecord`, `AuthUserRecord` (con `firstName?`, `role?`, `roles?`), `SignUpInput`, `SignInInput`, `AuthCookies`, `AuthTokenPayload`, `StoreRefreshTokenInput`, `AuthUserPayload`, `SignUpResult`, `SignInResult`, `RefreshTokenResult`, `SessionResult`.

### Validación Joi (schemas/auth.joi.ts)

```ts
SignInSchema: email (email, tlds:false, req), password (6..16, req)
SignUpSchema: firstName (4..50), lastName (4..50), birthday (date), email, password
```

---

## 8. Building Blocks — Client

### API (api/authAPI.js)

`SignInApi` (`POST /auth/signin`), `SignUpApi` (`POST /auth/signup`), `RefreshTokenApi` (`POST /auth/refresh-token` con `withCredentials` y header `CSRF-Token` desde cookie). Usan `axiosPublic`.

### Estado (slice/authSlice.js)

`authSlice` con `{ isLoading, user, isError, isAuth, errorMessage }`.

- `signInFetch`: guarda `response.data` en `user` y `accessToken` en `sessionStorage`.
- `refreshTokenFecth`: actualiza `accessToken` en `user` y sessionStorage.
- `logout` reducer: limpia estado y `sessionStorage.accessToken`.
- `updateAuthData`: reemplaza `user`.
  `useAuth`/`isAuth` consumido por la app; `SideBar.jsx` despacha `logout()`.

### Páginas y componentes

`pages/SignIn.jsx`, `pages/SignUp.jsx` (layout con `AuthWelcomeMessage` + `AuthFooter`); `SignInForm.jsx` (RHF + `zodResolver(signInSchema)` → `signInFetch`), `SignUpForm.jsx` (campos email/password; no llama a `SignUpApi`).

### Utils (utils/schema.js)

`signInSchema` (email + password 6..16); `signUpSchema` (solo email + password 6..16; los campos firstName/lastName/birthday están comentados).

---

## 9. Modelo de Datos

### `users` (schema.prisma:11-90)

Campos clave: `id`, `name` VarChar(100), `email` UNIQUE VarChar(254), `password` VarChar(100), `roleId` FK roles, `statusId` FK userStatus, `isAdmin` Boolean?, `lastUpdatedBy` Int, `lastUpdatedOn`, `socialSecurity`, `startDate`, `state`, `telephone`, `zipcode` (todos obligatorios). **No existen `firstName`/`lastName`**.

### `refreshToken` (schema.prisma:92-100)

| Columna     | Tipo      | Constraints      |
| ----------- | --------- | ---------------- |
| `id`        | Int       | PK autoincrement |
| `token`     | String    | UNIQUE           |
| `userId`    | Int       | FK → users.id    |
| `revoked`   | Boolean   | default false    |
| `issuedAt`  | DateTime  | default now()    |
| `revokedAt` | DateTime? |                  |

### `roles` (120-126) y `userStatus` (138-144)

`roles`: `id`, `code` UNIQUE VarChar(3) (C01 ADMIN, C02 USER, C03 MANAGER), `description`. `userStatus`: `id`, `code` UNIQUE, `description` UNIQUE.

---

## 10. Contratos de API

Base `/api/v1` · Cookies: `jwt` (httpOnly) y `csrfToken`.

### `POST /auth/signup`

Body (estricto): `{ firstName: 4..50, lastName: 4..50, birthday: date, email: email, password: 6..16 }`.
`201` → `{ accessToken, user: { id, firstName, picture, role } }` · `400` (débil/duplicado/validación) · `500`. **Hoy falla en persistencia (C-1).**

### `POST /auth/signin`

Body: `{ email, password: 6..16 }`. `200` → `{ accessToken, user: { id, firstName, picture, roleName, roleId } }` + cookies `jwt`, `csrfToken` · `400` email no registrado / password inválido · `429` rate limit.

### `GET /auth/session`

Header `Authorization: Bearer <jwt>`. `200` → `{ user: { name, picture, role, id } }` · `400` no encontrado · `401` sin token.

### `POST /auth/refresh-token`

Cookie `jwt` + header `CSRF-Token`. `200` → `{ accessToken }` + cookies rotadas · `400` sin refresh · `403` token revocado/reuso (revoca todos) · `403` CSRF inválido.

---

## 11. Validación

### Joi (Server)

`SignInSchema`: email + password 6..16. `SignUpSchema`: firstName/lastName 4..50, birthday date, email, password 6..16. `validateSchema` con `allowUnknown:false`.

### Zod (Client)

`signInSchema` y `signUpSchema`: email + password 6..16. **Mismatch**: Joi exige `firstName`, `lastName`, `birthday` en signup; el formulario cliente solo pide email/password.

---

## 12. Seguridad

**Limpio (verificado):**

- Bcrypt con coste ≥ 12 y salt único; comparación con `bcrypt.compare`.
- Fuerza de contraseña con zxcvbn (score ≥ 3).
- Access token con algoritmo explícito HS256, issuer/audience y expiración.
- Refresh token opaco en cookie `httpOnly`, con rotación y revocación masiva ante reuso.
- CSRF: `verifyCsrf` en `/refresh-token` + cookie `csrfToken` leída por el cliente.
- Rate limit específico en login y refresh.
- `verifyToken` con `requireEnv('SECRETKEY')` (falla ruidoso si falta).

**Hallazgos:**

- **[HIGH] A07** — `service.ts`: `comparePassword` no valida si `userExists.password` es un hash válido; además el signup no espera el hash (C-1).
- **[MEDIUM] A07** — `signIn` no verifica `statusId` del usuario: un usuario inactivo puede autenticarse.
- **[MEDIUM] A05** — `controller.ts`: cookies `jwt`/`csrfToken` con `secure: true` hardcodeado en signin/refresh (rompe desarrollo HTTP local con `sameSite: none`); `logOut` sí usa `isProduction`.
- **[MEDIUM] A04** — rate limiter general no registrado (ver `openspec/changes/adjust-global-rate-limit/`).
- **[LOW] A09** — `console.log('stored user', stored!.userId)` en `refreshToken` y varios `console.log` en slice cliente.

---

## 13. Bugs y Deuda Técnica (estado real)

### CRITICAL (bloqueantes)

**C-1 — Signup no persiste (contrato Joi ≠ modelo Prisma + hash sin await)** `[correctness]`
`apps/server/src/modules/auth/service.ts:43-49`:

```ts
user.password = encryptPassword(user.password) as unknown as string; // falta await
```

`encryptPassword` es async: se asigna una `Promise` a `password`. Además `SignUpSchema` exige `firstName`, `lastName`, `birthday`, pero el modelo `users` no tiene `firstName`/`lastName` y exige `name`, `socialSecurity`, `startDate`, `state`, `statusId`, `telephone`, `zipcode`, `lastUpdatedBy` (ninguno enviado). `createRow` (`utils/prisma/dao.ts:51`) delega en `prisma.users.create` → error de validación Prisma / password corrupto.
**Fix:** `await encryptPassword(...)`; alinear Joi/servicio con columnas reales de `users` (o mapear `name`) y rellenar defaults (`statusId`, `lastUpdatedBy`).

### HIGH

**H-2 — Logout no expuesto** `[correctness]`
`controller.logOut` y `service.logout` existen, pero `routes.ts` no registra `POST /auth/logout`; el cliente solo limpia el estado local (`logout` reducer) y el refresh token en BD sigue activo.
**Fix:** montar `router.post('/logout', authController.logOut)` (con `verifyCsrf` opcional) y llamarlo desde `SideBar`.

**H-3 — Refresh token no re-emite rol; access token post-refresh sin `rol`** `[design]`
`service.ts:174-189`: tras rotar, el nuevo access token se firma con `{ id: stored.userId }` (sin `rol`). El frontend no recupera identidad/rol hasta un nuevo signin.
**Fix:** cargar usuario+rol y firmar `{ id, rol }` como en signin.

### MEDIUM

- **M-1** `[design]` — Sin endpoint de logout (ver H-2): tokens revocados solo al cambiar de login/reuso.
- **M-2** `[correctness]` — `signIn` no verifica estado del usuario (bloqueo de cuentas inactivas).
- **M-3** `[correctness]` — `signUp` comprueba email con `getUserRegisteredByEmail` y luego crea (ventana de carrera; la unicidad de BD es el último guard).
- **M-4** `[design]` — `createToken` usa `expiresIn` por defecto (15m) para access token; no hay refresh automático explícito en el cliente salvo el interceptor de `axiosPrivateBaseQuery`.
- **M-5** `[docs]` — JSDoc de controller describe `req.body.name`; schemas y modelos desalineados.

### LOW / NIT

- **LOW** — `controller.ts`: `secure: true` hardcodeado en `signIn`/`refreshToken` (ver §12).
- **LOW** — `SignUpForm.jsx` no conecta el formulario con `SignUpApi`; `signUpSchema` cliente no pide campos del backend.
- **LOW** — `dao.ts`: `saveRefreshToken` (legacy) y `getUserById` sin uso claro.
- **NIT** — `service.ts`: código comentado de refresh antiguo; `signIn` loggea mensajes con emojis corruptos.
- **NIT** — `routes.ts`: rutas comentadas de change-password/forgot-password y comentarios pendientes.

### Reglas de negocio (invariantes)

| #   | Regla                                                | Cumple?                                 |
| --- | ---------------------------------------------------- | --------------------------------------- |
| R1  | Email único                                          | ✅ UNIQUE en BD (+ check previo)        |
| R2  | Password hasheado con bcrypt (coste ≥ 12)            | ❌ en signup falta `await` (C-1)        |
| R3  | Fortaleza mínima de password (zxcvbn ≥ 3)            | ✅ service `validatePasswordStrength`   |
| R4  | Access token firmado con HS256 + issuer/audience     | ✅ `createToken`                        |
| R5  | Refresh token rotado en cada uso                     | ✅ `refreshToken` revoca + guarda nuevo |
| R6  | Reuso de refresh revoca todos los tokens del usuario | ✅ `revokeAllRefreshTojeForUser` + 403  |
| R7  | Logout revoca refresh token y limpia cookie          | ⚠️ lógica OK, ruta no montada (H-2)     |
| R8  | Usuarios inactivos no pueden iniciar sesión          | ❌ no validado (M-2)                    |
| R9  | Signup asigna rol USER por defecto                   | ✅ `getUserRoleByCode(ROLESCODES.USER)` |
| R10 | CSRF en operaciones con cookies                      | ✅ `verifyCsrf` en refresh              |

---

## 14. Cobertura y Tests

- **Server**: `apps/server/tests/smoke/auth.smoke.test.ts` (4 casos smoke: signin existe, signup existe, session requiere auth; uno condicional con credenciales). No hay tests unitarios de `auth/service.ts` ni de rotación/reuso.
- **Client**: `AuthFooter.ui.test.jsx`, `AuthWelcomeMessage.ui.test.jsx`. Sin tests de `authSlice`, `SignInForm`, `SignUpForm`.
- **E2E**: sin spec específica de auth.
- **Authorization integration**: `tests/integration/security-functional/authorization-matrix.integration.test.ts` (indirecto).

---

## 15. Seguridad y Permisos (detalle)

`/signup` y `/signin` son públicos (con rate limit); `/session` usa `verifyToken`; `/refresh-token` usa CSRF + cookie httpOnly. No hay RBAC por permiso en auth (es la puerta de entrada). El rol viaja en el JWT (`rol`) y `checkRoleAuthOrPermisssion` hace bypass ADMIN por `roles.code === C01`, `isAdmin`, `roleId === 1` o `jwtId === 1`. Permisos RBAC del catálogo `permissions` no se consultan aquí.

---

## 16. Glosario

| Término           | Definición                                                    |
| ----------------- | ------------------------------------------------------------- |
| **Access token**  | JWT HS256 de corta duración devuelto en `signin`/`refresh`    |
| **Refresh token** | String opaco en cookie httpOnly, persistido en `refreshToken` |
| **Rotación**      | Cada refresh revoca el token anterior y emite uno nuevo       |
| **Reuso**         | Uso de un refresh ya revocado → 403 + revocación masiva       |
| **CSRF token**    | Token en cookie legible + header `CSRF-Token` en mutaciones   |
| **isAuth**        | Flag Redux que indica sesión activa en el cliente             |

---

## 17. Apéndices

### Archivos (LOC)

```
SERVER: types.ts (120), dao.ts (153), service.ts (281), controller.ts (152),
        routes.ts (48), schemas/auth.joi.ts (14)
CLIENT: api/authAPI.js (24), slice/authSlice.js (155), utils/schema.js (55),
        pages/SignIn.jsx (23), pages/SignUp.jsx (23),
        components/SignInForm.jsx (187), SignUpForm.jsx (191),
        AuthFooter.jsx (28), AuthWelcomeMessage.jsx (18)
```

### Middleware Stack (global, app.ts)

`helmet` → `permissions-policy` → `express.urlencoded` → `express.json({limit:'50mb'})` → `cookieParser` → `cors` → `telemetry` → `csrfConditional` en `/api/v1` → rutas → 404 → `sentry` → `errorHandler`. Auth añade `verifyToken`, `loginLimiter`, `refreshTokenLimiter`, `verifyCsrf` y `validateSchema` por ruta.

### Referencias

- `docs/architecture/rbac-system.md`
- `docs/application-context.md` §4, §7.3
- `apps/server/src/utils/jwt/createToken.ts`, `apps/server/src/utils/bcrypt/encrypt.ts`, `apps/server/src/middleware/verifyToken.ts`
- `openspec/changes/adjust-global-rate-limit/`
