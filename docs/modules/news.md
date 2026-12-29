# Módulo: News (Noticias) — Server + Client

> Documentación técnica **actualizada** del módulo **News**.
> arc42 / C4 / IEEE 1016 · End-to-end (frontend → backend).
> Backend: `apps/server/src/modules/news/` (TypeScript). Client: `apps/client/src/modules/news/`.
> **Estado real**: read path usable; write path roto (ver §13). Última revisión: 2026-12-28.

---

## 1. Metadatos

| Campo            | Valor                                                                    |
| ---------------- | ------------------------------------------------------------------------ |
| **Módulo**       | `news`                                                                   |
| **Estado real**  | Read path usable · Write path bloqueado (C-1, H-2, H-3, H-4)             |
| **Path Server**  | `apps/server/src/modules/news/` (`.ts`, migración completada 2026-11-13) |
| **Path Client**  | `apps/client/src/modules/news/` (`.jsx`)                                 |
| **Base URL API** | `/api/v1/news`                                                           |
| **Mounted at**   | `apps/server/src/routes/v1/index.ts:34` → `router.use('/news', news)`    |

---

## 2. Introducción y Objetivos

Gestión de **avisos/noticias internas** (≤400 chars) con ciclo de vida **ACTIVE → PENDING → CLOSED** y auditoría completa (created/pending/closed × by/on). Soporte esqueletizado para documentos adjuntos (Cloudinary comentado en service).

**Funcionalidades previstas:**

- CRUD de noticias con filtros por descripción, fechas y estado
- FSM de status: ACTIVE (C01) → PENDING (C02) → CLOSED (C03)
- Auditoría row-level: `createdBy/createdOn`, `pendingBy/pendingOn`, `closedBy/closedOn`
- Documentos adjuntos vía Cloudinary (**no implementado**, código comentado)
- Paginación server-side forzada (error si `take <= 0`)

**Funcionalidades realmente operativas hoy:** listar, filtrar (parcial), paginar, eliminar, catálogo de estados, RBAC, CSRF/JWT. Crear/editar y render de la página están rotos.

---

## 3. Contexto y Alcance

```
[Admin / Manager / User]  ──JWT+CSRF──▶  News Module  ──CRUD──▶  /api/v1/news
                                              │
                                              ├── N:1 ──▶  newsStatus (C01/C02/C03)
                                              ├── N:1 ──▶  users (createdBy/pendingBy/closedBy)
                                              └── 1:1 ──▶  settings.displayNews (gate del link en sidebar)
```

**In-Scope**: CRUD noticias, status FSM, filtros, paginación, RBAC, auditoría.
**Out-of-Scope**: publicación programada, notificaciones push, workflow de aprobación multi-paso, soft-delete.

---

## 4. Restricciones

| ID   | Restricción                                                           |
| ---- | --------------------------------------------------------------------- |
| C-01 | PostgreSQL + Prisma ORM                                               |
| C-02 | Express.js + React + RTK Query                                        |
| C-03 | JWT (`verifyToken`) obligatorio en todas las rutas                    |
| C-04 | `description` max 400 chars (Joi + `VarChar(400)` + client maxLength) |
| C-05 | Paginación requerida (`getSafePagination`, cap 100)                   |
| C-06 | CSRF token en mutaciones (cookie + header `CSRF-Token`)               |
| C-07 | `newsStatus` no se puede borrar si hay `news` (FK RESTRICT)           |

---

## 5. Stack Tecnológico

Express, Prisma, PostgreSQL, React, RTK Query, Joi, Zod, react-hook-form, Multer, Cloudinary (comentado), date-fns, react-i18next, shadcn/ui (Dialog, Select, Textarea, Input, Button, Calendar, Popover).

---

## 6. Arquitectura del Módulo

```
apps/server/src/modules/news/
├── types.ts              # contratos de dominio (Prisma-derived NewsListItem)
├── dao.ts                # Prisma puro: getAllNews+buildNewsWhere, getAllNewsStatus, createNew, updateRow, deleteRow
├── service.ts            # paginación, reglas de status/audit, delete, statuses
├── controller.ts         # 5 handlers (JSDoc desactualizado)
├── routes.ts             # 5 rutas, RBAC, Joi, multer, OpenAPI inline
└── schemas/news.joi.ts   # News (dead), NewsCreateSchema, NewsUpdate, NewsFilters

apps/client/src/modules/news/
├── api/newsAPI.js        # RTK Query (5 endpoints, tag 'News')
├── pages/News.jsx        # estado de página, trigger lazy, handlers, layout
├── components/
│   ├── NewsDatatable.jsx      # 8 columnas, row-click → edit
│   ├── NewsDialog.jsx         # create/edit dialog (CRASH C-1)
│   ├── NewsFiltersForm.jsx    # filtros description/from/to/status
│   └── index.js
└── utils/
    ├── schema.js         # Zod NewsDialogSchema, NewsFiltersSchema
    ├── enums.js          # NewsStatusCode C01/C02/C03
    ├── adapters.js       # adaptQueryStatus (exportado, nunca importado)
    └── index.js
```

---

## 7. Building Blocks — Server

### Router (routes.ts)

Middleware global del router: `router.use(verifyToken)` (L20). Cada ruta añade RBAC + validación.

| Método | Ruta      | Middlewares (orden)                                                                                                                | Handler            |
| ------ | --------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| GET    | `/`       | `checkRoleAuthOrPermisssion{ADMIN,MANAGER,USER + canViewNews}` → `validateQueryParams(NewsFilters)`                                | `getAllNews`       |
| GET    | `/status` | `checkRoleAuthOrPermisssion{... + canViewNews}`                                                                                    | `getAllNewsStatus` |
| POST   | `/`       | `checkRoleAuthOrPermisssion{... + canCreateNews}` → `validateSchema(NewsCreateSchema)` → `upload.single('document')`               | `createNew`        |
| PATCH  | `/:id`    | `checkRoleAuthOrPermisssion{... + canEditNews}` → `validatePathParam` → `validateSchema(NewsUpdate)` → `upload.single('document')` | `updateById`       |
| DELETE | `/:id`    | `checkRoleAuthOrPermisssion{... + canDeleteNews}` → `validatePathParam`                                                            | `deleteById`       |

Roles permitidos en todos los endpoints: ADMIN, MANAGER, USER.

### Controller (controller.ts)

- `getAllNews(req.safeQuery)` → `globalResponse(res, 200, { dataList, total })`
- `getAllNewsStatus()` → `globalResponse(res, 200, data)`
- `createNew(req.body, req.userId)` → `globalResponse(res, 201, { message })`
- `updateById(req.params.id, req.body, req.userId)` → `globalResponse(res, 200, { message })`
- `deleteById(req.params.id)` → `globalResponse(res, 200, { message })`

`req.userId` proviene del JWT decodificado (verifyToken), no del body. El comentario `// viene del token cambiar al body` (controller.ts:41) es engañoso pero inofensivo.

### Service (service.ts)

- `getAllNews`: `getSafePagination` (default 20, cap 100), valida `take > 0`, delega a dao.
- `createNew(userId, data)`: arma `{createdOn: new Date(), createdBy: userId}`. Si `statusCode === 'C02'` (PENDING) → setea `pendingBy/pendingOn`. Cloudinary upload comentado.
- `updateById(userId, newId, data)`: si `statusCode === 'C03'` (CLOSED) → `closedBy/closedOn`; si `'C02'` → `pendingBy/pendingOn`. Cloudinary update comentado. **Muta el argumento `data`** (impureza, NIT).
- `deleteById(id)`: Cloudinary delete comentado. Hard delete.
- `getAllNewsStatus`: sin parámetros, retorna todos los status.

### DAO (dao.ts)

- `getAllNews`: `prisma.news.findMany` con `where` dinámico (`description contains`, `createdOn gte/lte`, `status.code equals`), `include: { status, userNewsCreated, userNewsClosed, userNewsPending }`, `take/skip`. `count` separado con la **misma** `buildNewsWhere`.
- `buildNewsWhere`: compartido entre findMany y count (evita drift). ⚠️ Bug H-3: sobrescribe la clave `AND` cuando se combinan description + rango de fechas.
- `createNew`: `prisma.news.create` con `userNewsCreated: { connect }`, `status: { connect }`. Acepta `pendingBy/pendingOn` opcionales.
- `updateRow`: construcción dinámica; `userNewsPending`/`userNewsClosed` condicionales con `connect`.
- `deleteRow`: `prismaService.deleteRow` genérico.
- `getAllNewsStatus`: `prisma.newsStatus.findMany`.

### Tipos (types.ts)

- `News = Prisma.newsGetPayload<object>`
- `NewsStatus = Prisma.newsStatusGetPayload<object>`
- `NewsListItem = Prisma.newsGetPayload<{ include: { status, userNewsCreated, userNewsClosed, userNewsPending } }>` — derivado de Prisma, por lo que cambiar un `include` rompe el contrato en compilación (buena práctica).
- `CreateNewsInput`, `UpdateNewsInput`, `NewsFilters` (contratos de API).

### Validación Joi (schemas/news.joi.ts)

```ts
NewsCreateSchema: description (1..400 req), statusId (int req), statusCode (str ≤3 req), document (str allow '')
NewsUpdate:      description (1..400 opt), statusId (int opt), statusCode (str opt), document (str allow '' opt)
NewsFilters:     description (1..30 allow ''), statusCode (len 3 allow ''), toDate/fromDate (date allow ''), limit (1..100 opt), page (1..1000 opt)
```

`News` (export dead, idéntico a `NewsCreateSchema`, sin uso). `validateSchema`/`validateQueryParams` corren con `abortEarly:false` + `allowUnknown:false` (whitelist estricta).

---

## 8. Building Blocks — Client

### RTK Query (api/newsAPI.js)

| Endpoint           | Ruta             | Método | Tags               |
| ------------------ | ---------------- | ------ | ------------------ |
| `getAllNews`       | `/news` (params) | GET    | provides `News`    |
| `getAllNewsStatus` | `/news/status`   | GET    | (sin tags)         |
| `createNew`        | `/news/`         | POST   | invalidates `News` |
| `updateNewById`    | `/news/${id}`    | PATCH  | invalidates `News` |
| `deleteNewById`    | `/news/${id}`    | DELETE | invalidates `News` |

Base query = `axiosPrivateBaseQuery` sobre `axiosPrivate`: inyecta `Authorization: Bearer` (sessionStorage) y `CSRF-Token` (cookie) en post/put/patch/delete. En 401 refresca y reintenta una vez.

### Página (pages/News.jsx, 294 LOC)

`useNewsPageState()` posee: `selectedRow`, `openDialog`, `actionDialog`, `alertProps`, `openAlertDialog`, `pagination {pageIndex:0, pageSize:20}`, `filters`.

**Único disparador backend**: `useEffect` (L165-171) → `trigger({ page: pageIndex+1, limit: pageSize, ...filters })`. `isLoadingPage` ORa 7 flags de loading/fetching en un overlay `Spinner`.

Handlers extraídos como factories para testabilidad: `makeFilterHandlers`, `buildSaveAlertProps`, `buildErrorAlertProps`, `makeSaveHandler`, `makeDeleteHandler`, `buildNewsLayout`.

⚠️ `makeSaveHandler` envía `createNew(result)` / `updateNewById({id, data: result.body})` **sin adaptar** el shape del formulario al contrato de la API (H-2).

### Componentes

**NewsDatatable.jsx** (101 LOC): columnas `createdOn` (dd/MM/yyyy), `description` (truncate 30), `status.description`, `userNewsCreated.name`, `userNewsPending.name`, `pendingOn`, `userNewsClosed.name`, `closedOn`. Row click → `handleEditDialog`. Delega a `DataTable` compartido con `totalRows`.

**NewsDialog.jsx** (469 LOC): form con `description` (Textarea), `status` (Select), `document` (file input), audit fields readonly. `useNewsDialogForm` usa `zodResolver(NewsDialogSchema)`. En edit envía solo campos dirty vía `pickDirty`. `newId = selectedRow?.id ?? null`. `isClosed = newId && statusCodeSaved === CLOSED`.

- `NewsStatusField`: en create filtra CLOSED; en edit muestra los 3. Deshabilitado si closed.
- Footer: Guardar oculto si CLOSED; Eliminar disponible.
  ⚠️ **C-1**: `statusCodeSaved = useMemo(() => selectedRow?.status.code ?? null, ...)` lanza `TypeError` cuando `selectedRow={}` (estado inicial).

**NewsFiltersForm.jsx** (259 LOC): RHF + `zodResolver(NewsFiltersSchema)`; campos `description`, `fdate`, `tdate`, `statusNews`. Submit mapea a `{description, fromDate, toDate, statusCode}`. Botones Search/Add/Clear. ⚠️ Clear solo resetea inputs, no reaplica filtros (LOW).

### Utils

- `schema.js` (Zod): `NewsDialogSchema` (`description` min1, `status` {id,code,description}, `.passthrough()`), `NewsFiltersSchema` (opcionales + refine `fdate <= tdate`).
- `enums.js`: `NewsStatusCode` — ACTIVE C01, PENDING C02, CLOSED C03.
- `adapters.js`: `adaptQueryStatus` (exportado, nunca importado — dead code).

---

## 9. Modelo de Datos

### `news` (schema.prisma:224-241)

| Columna       | Tipo        | Constraints                          |
| ------------- | ----------- | ------------------------------------ |
| `id`          | `Int`       | PK autoincrement                     |
| `description` | `String`    | `VarChar(400)` NOT NULL              |
| `document`    | `String?`   | URL (nunca escrita hoy)              |
| `documentId`  | `String?`   | Cloudinary public_id (nunca escrita) |
| `statusId`    | `Int`       | FK → newsStatus.id (RESTRICT)        |
| `createdBy`   | `Int`       | FK → users.id NOT NULL               |
| `createdOn`   | `DateTime`  | `Timestamp(3)` NOT NULL              |
| `pendingBy`   | `Int?`      | FK → users.id                        |
| `pendingOn`   | `DateTime?` | `Timestamp(3)`                       |
| `closedBy`    | `Int?`      | FK → users.id                        |
| `closedOn`    | `DateTime?` | `Timestamp(3)`                       |

Sin `updatedAt`, sin `deletedAt`, sin `@@index`. Delete = hard delete.

### `newsStatus` (schema.prisma:217-222)

| Columna       | Tipo     | Constraints          |
| ------------- | -------- | -------------------- |
| `id`          | `Int`    | PK autoincrement     |
| `code`        | `String` | UNIQUE `VarChar(3)`  |
| `description` | `String` | UNIQUE `VarChar(10)` |

Codes seedeados (`prisma/seed.ts:263-275`): C01=ACTIVE, C02=PENDING, C03=CLOSED.

### Relaciones

```
users ──1:N── newsCreated  (news.createdBy, required)
users ──1:N── newsPending  (news.pendingBy, optional)
users ──1:N── newsClosed   (news.closedBy,  optional)
newsStatus ──1:N── news    (news.statusId)
settings.displayNews (Boolean? default false) — solo gate del link en sidebar
```

Inversas declaradas en `users` (schema.prisma:37-39). `settings.displayNews` (schema.prisma:247) controla solo la visibilidad del link en `SideBar.jsx:108`, no la ruta.

---

## 10. Contratos de API

Base: `/api/v1` · Auth: `Authorization: Bearer <jwt>` · Mutaciones requieren `CSRF-Token` header.

### `GET /news`

Query (whitelist, `NewsFilters`): `description?` (1-30), `statusCode?` (len 3 o `''`), `fromDate?`/`toDate?` (date o `''`), `limit?` 1-100 (default 20, cap 100), `page?` 1-1000 (default 1).
`200` → `{ success:true, statusCode:200, data:{ dataList:[{id, description, document, documentId, createdOn, pendingOn, closedOn, status:{id,code,description}, userNewsCreated:{name}, userNewsPending:{name}, userNewsClosed:{name}}], total:number } }`
`400` query inválida · `401` · `403` · `500`.

### `GET /news/status`

Sin params. `200` → `{ success:true, statusCode:200, data:[{id, code, description}, …] }`.

### `POST /news`

Body (JSON, whitelist estricta): `{ description: string 1..400, statusId: int≥1, statusCode: string≤3, document?: string }`. Todos excepto `document` requeridos.
`201` → `{ success:true, statusCode:201, data:{ message:'Item created successfully' } }` · `400` · `401` · `403` · `500`.
Nota: `upload.single('document')` corre **después** de Joi, por lo que un request multipart falla validación antes de que multer parsee el body (§13 M-8).

### `PATCH /news/:id`

Path: `id` debe matchear `/^[0-9]+$/` y ser safe integer > 0 (validatePathParam).
Body (todos opcionales, whitelist estricta): `{ description?, statusId?, statusCode?, document? }`. `closedBy/closedOn/pendingBy/pendingOn/documentId` no se aceptan — el service los deriva de `statusCode`.
`200` → `data:{ message:'Item updated successfully' }` · `204` si la fila no existe (P2025) · `400` · `401` · `403`.

### `DELETE /news/:id`

Path como arriba, sin body.
`200` → `data:{ message:'Item deleted successfully' }` · `204` si no existe · `401` · `403`.

---

## 11. Validación

### Joi (Server) — `schemas/news.joi.ts`

```ts
NewsCreateSchema: description (1..400 req), statusId (int req), statusCode (str ≤3 req), document (str allow '')
NewsUpdate:      description (1..400 opt), statusId (int opt), statusCode (str opt), document (str allow '' opt)
NewsFilters:     description (1..30 allow ''), statusCode (len 3 allow ''), fromDate/toDate (date allow ''), limit (1..100 opt), page (1..1000 opt)
```

### Zod (Client) — `utils/schema.js`

```ts
NewsDialogSchema: description (min1), status ({ id:number, code, description }), .passthrough()
NewsFiltersSchema: description (opt), fdate (date|string opt), tdate (date|string opt), statusNews (string opt)
                   + refine: fdate <= tdate
```

**Mismatch conocido**: cliente envía `status` (objeto) pero servidor espera `statusId` + `statusCode` (H-2). Cliente mapea `fdate/tdate` → `fromDate/toDate` en submit (NewsFiltersForm L215-216).

---

## 12. Seguridad

**Limpio (verificado):**

- Auth: todas las rutas detrás de `router.use(verifyToken)` (routes.ts:20); `req.userId` del JWT.
- Authz: cada ruta con `checkRoleAuthOrPermisssion` con permiso específico; path no-admin fail-closed (403). ADMIN bypass intencional.
- CSRF: `csrfConditional` en `/api/v1` (app.ts:182) + `timingSafeEqual` (verifyCsrf.ts:44) + cliente envía header (axios.js:35-37).
- Injection (OWASP A03): sin SQL crudo; path param regex-validado; query/body whitelisted con `allowUnknown:false`; paginación capeada.
- XSS (OWASP A03): sin `dangerouslySetInnerHTML`; React escapa por defecto.
- Datos sensibles (OWASP A01): solo `users.name` expuesto en el listado.
- Headers: helmet + Permissions-Policy antes de cualquier ruta (app.ts:22-33).

**Hallazgos:**

- **[HIGH] A04** — `routes.ts:179-188,246-256` + `utils/multer/multer.ts:4-5`: multer con `memoryStorage()` sin `limits` ni `fileFilter`; corre después de Joi. Fix: limits + fileFilter, mover multer antes de `validateSchema`.
- **[MEDIUM] A04** — `middleware/rateLimit.ts:22`: el limiter general no está registrado. `news/routes.js` figura pendiente en `openspec/changes/adjust-global-rate-limit/tasks.md:20`.
- **[LOW] A03** — `schemas/news.joi.ts:7,14,21`: `document: Joi.string().allow('')` acepta cualquier string de cualquier longitud. Fix: `Joi.string().uri({scheme:['http','https']}).max(2048).allow('')`.
- **[LOW] A01** — `middleware/verifyRole.ts:50-51`: bypass admin por `user.roleId === 1 || jwtId === 1`. Fix: basarse solo en `roles.code === C01` / `isAdmin`.

---

## 13. Bugs y Deuda Técnica (estado real)

### CRITICAL (bloqueantes)

**C-1 — Página `/news` crashea en primer render** `[correctness]`
`components/NewsDialog.jsx:379`:

```js
const statusCodeSaved = useMemo(
  () => selectedRow?.status.code ?? null,
  [selectedRow?.status]
);
```

`selectedRow` inicial es `{}` (truthy), por lo que optional chaining no short-circuita: `({}).status` → `undefined`, luego `.code` → `TypeError`. `NewsDialog` se renderiza incondicionalmente (News.jsx:241) y `useNewsDialogForm` se llama sin guard (NewsDialog.jsx:420-421). Resultado: pantalla de error 500 global (ErrorBoundary en main.jsx:88-94).
**Fix:** `selectedRow?.status?.code ?? null`. Añadir test de render con `selectedRow={{}}`.

### HIGH

**H-2 — Create y cambio de estado no coinciden con el contrato API** `[correctness]`
Cliente envía el objeto form raw `{description, status:{id,code,description}, …}` (Zod `.passthrough()`). Servidor espera `statusId` + `statusCode` y rechaza el resto (`allowUnknown:false`). Resultado: `POST` → 400; `PATCH` con cambio de status → 400. Solo edición de descripción pasa.
**Fix:** añadir adaptador `toNewsPayload` en `pages/News.jsx` (o `utils/adapters.js`) siguiendo el patrón de `ProductsForms.jsx:71-84`. Añadir integration test round-trip.

**H-3 — `buildNewsWhere` descarta el filtro de descripción si hay rango de fechas** `[correctness]`
`dao.ts:84-115`: los tres spreads escriben la misma clave `AND`; el último sobrescribe. `{description, fromDate, toDate}` → `{AND:[createdOn…]}` (descripción perdida).
**Fix:** construir `const and: Prisma.NewsWhereInput[] = []` y pushear cada predicado, luego `...(and.length ? { AND: and } : {})`.

**H-4 — `statusId` y `statusCode` son dos inputs independientes del cliente** `[domain:invariant]`
`news.joi.ts:5-6,12-13,19-20` aceptan ambos sin cross-check; service persiste `statusId` pero deriva audit de `statusCode`. Se puede enviar `{statusId:3 (CLOSED), statusCode:'C01'}` → CLOSED sin `closedBy/closedOn`.
**Fix:** aceptar solo `statusId` y resolver `code` server-side con `prisma.newsStatus.findUnique` (rechazar ids desconocidos con 400).

### MEDIUM

- **M-1** `[domain:invariant]` — service.ts:107-115 sin guard de transición: ACTIVE→CLOSED salta PENDING (dropdown ofrece CLOSED a cualquier fila no cerrada); fila CLOSED reabrible vía API; `closed*/pending*` nunca se limpian (dao.ts:203-218 solo escribe) → `closedOn` stale en datatable. Fix: allow-list `{ACTIVE:[PENDING,CLOSED], PENDING:[ACTIVE,CLOSED], CLOSED:[]}` + limpiar `closedBy/closedOn` al reabrir.
- **M-2** `[correctness]` — `NewsFiltersForm.jsx:215-216`: `formatISO(new Date(fdate), 'yyyy-MM-dd')` pasa string donde date-fns espera options; se ignora. Backend hace `createdOn: { lte: new Date(toDate) }` → excluye todo lo creado el día final. Fix: `format(new Date(fdate),'yyyy-MM-dd')` o backend `< toDate + 1 día`.
- **M-3** `[correctness]` — `dao.ts:88`: `contains` en Postgres es case-sensitive (LIKE). Fix: `contains, mode: 'insensitive'`.
- **M-4** `[correctness]` — `news.joi.ts:25` cap de descripción en filtro a 30 chars vs input 400. `News.jsx` nunca lee `error` de `useLazyGetAllNewsQuery` (L150) → fallo silencioso. Fix: alinear límite o quitar `max` en filtro; renderizar error.
- **M-5** `[domain:audit]` — delete duro (`utils/prisma/dao.ts:142-147`), sin `deletedAt` ni registro. Fix: soft-delete o evento de audit.
- **M-6** `[perf]` — `dao.ts:36-62`: findMany + count sin `orderBy` ni transacción → orden no garantizado, total puede desfasar. Fix: `orderBy: { createdOn: 'desc' }` + opcional `$transaction`.
- **M-7** `[docs]` — `controller.ts:13-16,32-36,55-58` documenta `title/content/publishDate`, `DRAFT/PUBLISHED/ARCHIVED` que no existen; `routes.ts:31` describe `GET /news` como "lista de eventos". Fix: reescribir desde `types.ts`.
- **M-8** `[design]` — `routes.ts:185-186,253-254`: `validateSchema` antes de `upload.single` → multipart falla antes de parsear; Cloudinary comentado (`service.ts`); file input ignora props de RHF (`NewsDialog.jsx:74` `render={() => (...)}`). Feature de documento no-funcional en todas las capas. Fix: implementar (multer antes de Joi, limits/MIME, Cloudinary o storage local, wire del input) o eliminar control + columnas + código comentado.
- **M-9** `[correctness]` — `errorHandler.ts:80-84,165-166` mapea `P2025 → 204`. En `PATCH /news/:id` una fila borrada por otro usuario devuelve success con body vacío y el cliente muestra "updated successfully". Fix: 404 para verbos de escritura distintos de DELETE.

### LOW / NIT

- **LOW** `NewsDatatable.jsx:51,61`: formato `dd/MM/yyyy/hh:mm:s aaa` → `05/01/2026/04:30:5 am`. Usar `dd/MM/yyyy HH:mm:ss`.
- **LOW** `NewsDatatable.jsx:11-14`: `buildTruncatedTextCell` hace `value.length` sin null-guard (el cell de fecha sí guarda).
- **LOW** `News.jsx:150`: default `{data:[]}` → `totalRows` undefined antes del primer fetch (warning PropTypes).
- **LOW** `config/fieldLimits.js:29-32`: `news.title: 30` dead (no hay columna title). Eliminar.
- **LOW** `NewsFiltersForm.jsx:226-228`: Clear solo resetea inputs, no reaplica filtros.
- **NIT** `schemas/news.joi.ts:3-8`: export `News` dead.
- **NIT** ~35 LOC de código comentado (Cloudinary en service, select en dao, seed de news en seed.ts:385). Eliminar o ticketear.
- **NIT** `service.ts:41-43`: `if (!take || take <= 0) throw` inalcanzable (getSafePagination siempre ≥1) y mapearía a 500.
- **NIT** `dao.ts:130`: `return Promise.resolve(news)` redundante en async.
- **NIT** `controller.ts:41`: comentario invertido. `newsAPI.js:20,34,44,53`: comentarios dicen "tag 'Notes'".
- **FYI** `newsAPI.js:39`: POST a `/news/` (trailing slash) vs resto `/news`.
- **FYI** `News.jsx` delete flow llama `setOpenAlertDialog(true)` dos veces seguidas (L124, L118).

### Reglas de negocio (invariantes)

| #   | Regla                                                | Cumple?                                                                          |
| --- | ---------------------------------------------------- | -------------------------------------------------------------------------------- |
| R1  | description 1..400                                   | ✅ Joi + VarChar(400) + maxLength                                                |
| R2  | createdBy/createdOn siempre al crear                 | ✅ service.ts:71-72                                                              |
| R3  | Crear como PENDING escribe pendingBy/On              | ✅ service.ts:73-75                                                              |
| R4  | Transición a CLOSED escribe closedBy/On              | ✅ (solo escritura) service.ts:107-110                                           |
| R5  | Transición a PENDING escribe pendingBy/On            | ✅ (solo escritura) service.ts:112-115                                           |
| R6  | Orden de lifecycle ACTIVE→PENDING→CLOSED, sin saltos | ❌ nunca validado server-side                                                    |
| R7  | CLOSED es terminal (inmutable)                       | ⚠️ solo UI (NewsDialog L112/L356); API acepta `statusCode:'C01'` en fila cerrada |
| R8  | closed*/pending* se limpian al mover estado          | ❌ nunca se limpian (dao.ts:203-218 solo escribe)                                |
| R9  | statusId y statusCode describen el mismo status      | ❌ ambos vienen del cliente independientemente                                   |
| R10 | Usuarios de audit son FKs reales                     | ✅ Prisma connect                                                                |
| R11 | Upload de documento persiste archivo                 | ❌ no-funcional end-to-end (M-8)                                                 |
| R12 | Paginación acotada                                   | ✅ pagination.ts:28-31                                                           |
| R13 | Delete deja trail de audit                           | ❌ hard delete, sin log                                                          |

---

## 14. Cobertura y Tests

- **Server**: no existe `tests/**/*news*` (integration vacío).
- **Client**: solo `components/NewsDatatable.ui.test.jsx` + snapshot. Sin tests de `NewsDialog`, `NewsFiltersForm`, `News.jsx`, `newsAPI`.
- **E2E**: `e2e/` no referencia news.
- **Schema property test**: `tests/unit/properties/schemas-all.properties.unit.test.ts:13` (única referencia).
- **OpenSpec**: `openspec/changes/add-patch-endpoints/tasks.md:66` (7.3 smoke pendiente); `openspec/changes/adjust-global-rate-limit/tasks.md:20` (rate limiter pendiente).

---

## 15. Seguridad y Permisos (detalle)

Ver §12. Permisos seedeados (`prisma/seed.ts:20-23`): `canViewNews`, `canCreateNews`, `canEditNews`, `canDeleteNews`. Roles ADMIN/MANAGER/USER. `checkRoleAuthOrPermisssion` (verifyRole.ts:126-202): ADMIN bypass por role code C01/isAdmin/roleId===1 o jwtId===1; no-admin requiere rol en allowedRoles Y ≥1 permiso (fail-closed).

---

## 16. Glosario

| Término          | Definición                                     |
| ---------------- | ---------------------------------------------- |
| **newsStatus**   | Catálogo de estados con code 3 chars (C01-C03) |
| **FSM**          | ACTIVE → PENDING → CLOSED                      |
| **NewsListItem** | Tipo derivado de Prisma payload con includes   |
| **pickDirty**    | Envía solo campos modificados en PATCH         |

---

## 17. Apéndices

### Archivos (LOC)

```
SERVER: types.ts (111), dao.ts (239), service.ts (158), controller.ts (97), routes.ts (305), schemas/news.joi.ts (31)
CLIENT: api/newsAPI.js (68), pages/News.jsx (294), NewsDatatable.jsx (101), NewsDialog.jsx (469), NewsFiltersForm.jsx (259), utils/schema.js (39), utils/enums.js (5), utils/adapters.js (21)
```

### Middleware Stack (global, app.ts)

`helmet` (L22) → `permissions-policy` (L27) → `express.urlencoded` (L34) → `express.json({limit:'50mb'})` (L39) → `cookieParser` (L46) → `cors` (L48) → `telemetry` (L52) → `csrfConditional` en `/api/v1` (L182) → rutas → 404 (L191) → `sentry` (L232) → `errorHandler` (L235). `verifyToken` se monta a nivel de router de news (routes.ts:20).

### Referencias

- Informe de análisis profundo: delegación @reviewer (2026-12-28) — veredicto NEEDS CHANGES.
- `docs/quality/testing-architecture.md`, `docs/quality/code-style.md`.
- `openspec/changes/add-patch-endpoints/`, `openspec/changes/adjust-global-rate-limit/`.
- Patrón de adaptador de referencia: `apps/client/src/modules/products/pages/ProductsForms.jsx:71-84`.
- `erp-domain-invariants` skill (money/stock/orders/RBAC/audit) — news toca audit y RBAC.
