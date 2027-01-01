# Módulo: Notes (Notas) — Server + Client

> Documentación técnica **actualizada** del módulo **Notes**.
> arc42 / C4 / IEEE 1016 · End-to-end (frontend → backend).
> Backend: `apps/server/src/modules/notes/` (TypeScript). Client: `apps/client/src/modules/notes/`.
> **Estado real**: tablero de notas por columnas con menciones, hashtags, favoritos y notificaciones SSE; **sin ownership check en update/delete** (ver §13 H-1). Última revisión: 2026-12-28.

---

## 1. Metadatos

| Campo            | Valor                                                                   |
| ---------------- | ----------------------------------------------------------------------- |
| **Módulo**       | `notes`                                                                 |
| **Estado real**  | Operativo con hallazgo IDOR en mutaciones                               |
| **Path Server**  | `apps/server/src/modules/notes/` (`.ts`)                                |
| **Path Client**  | `apps/client/src/modules/notes/` (`.jsx`, `.js`)                        |
| **Base URL API** | `/api/v1/notes`                                                         |
| **Mounted at**   | `apps/server/src/routes/v1/index.ts:36` → `router.use('/notes', notes)` |

---

## 2. Introducción y Objetivos

**Tablero de notas** estilo kanban (`noteColumns`: BACKLOG/ACTIVE/COMPLETED): nota con título, contenido, color (mapeado por columna/estado), columna (`columnId`), favoritos por usuario (`user_notes_favorites`), etiquetas (`hashtags` vía `note_hashtags`) y **menciones** (`@nombre`) en el contenido → tabla `mentions` con notificación SSE al mencionado, backlog de menciones no leídas y marcado como leídas.

**Funcionalidades previstas:**

- Listado de notas con `searchTerm`, `statusCode`, `hashtagId` (uno o varios), `isFavorite`, `scope` (`mine`/`mixed`).
- Conteo por columna (`GET /notesCount`) y columnas (`GET /notesColumns`).
- Alta/edición con sincronización de menciones y hashtags; cambio de columna (`PATCH /noteColumn`); toggle favorito (`PATCH /:id/fav`); borrado.
- Menciones: `GET /mentions/backlog`, `PATCH /mentions/read`, `GET /:id/mentions`.
- Hashtags: `GET/POST/PATCH/DELETE /hashtags`.

**Funcionalidades operativas hoy:** todas las anteriores.

---

## 3. Contexto y Alcance

```
[User/Manager/Admin] ──JWT──▶ notes ──▶ /api/v1/notes
                                 ├── N:1 ──▶ noteColumns (columnId)
                                 ├── N:1 ──▶ users (createdBy)
                                 ├── 1:N ──▶ mentions ──▶ users (mencionado/por) + SSE
                                 ├── 1:N ──▶ note_hashtags ──▶ hashtags
                                 └── 1:N ──▶ user_notes_favorites
```

**In-Scope**: CRUD de notas, tablero por columnas, hashtags, favoritos, menciones enriquecidas y su notificación/backlog, RBAC básico por rol.
**Out-of-Scope**: permisos granulares por nota, edición colaborativa en tiempo real, adjuntos, historial de versiones, notas privadas por usuario.

---

## 4. Restricciones

| ID   | Restricción                                                                          |
| ---- | ------------------------------------------------------------------------------------ |
| C-01 | PostgreSQL + Prisma ORM                                                              |
| C-02 | Express + React + RTK Query                                                          |
| C-03 | `verifyToken` en todo el router; RBAC de rol global: ADMIN, MANAGER, USER            |
| C-04 | Sin permisos específicos por endpoint (solo filtro global de roles)                  |
| C-05 | `title` ≤50, `content` ≤2000, `hashtagIds` ≤20, `name` hashtag ≤50 (trim, único)     |
| C-06 | `scope`: `mine` (creador = usuario) o `mixed` (creador o mencionado); default `mine` |
| C-07 | Menciones: se excluyen auto-menciones; notificación SSE al mencionado                |
| C-08 | Colores: `colorMapper` (columna/estado → color hex)                                  |

---

## 5. Stack Tecnológico

Express, Prisma, PostgreSQL, Joi, React, RTK Query, React Hook Form + Zod, react-i18next, shadcn/ui, SSE (notificaciones), parser de menciones propio (`mentionParser.ts`, con baseline/bench).

---

## 6. Arquitectura del Módulo

```
apps/server/src/modules/notes/
├── routes.ts                      # 17 rutas
├── controller.ts                  # handlers
├── service.ts                     # menciones, notificaciones, orquestación
├── dao.ts                         # listado con scope/filtros, CRUD, menciones, hashtags, favoritos
├── types.ts
├── schemas/notes.joi.ts
├── utils/mentionParser.ts (+ unit test, baseline.json, bench)
├── utils/colorMapper.ts, utils/index.ts
└── notes-mentions.unit.test.ts, utils/notes-mentions.unit.test.ts

apps/client/src/modules/notes/
├── api/notesAPI.js
├── pages/Notes.jsx
├── components/NotesColumn.jsx, NotesCard.jsx, NotesCreateDialog.jsx, NotesEditDialog.jsx,
│             NotesViewDialog.jsx, NotesFilters.jsx,
│             NotesHashtagCreator.jsx, NotesHashtagSelector.jsx
├── hooks/useGetNoteColumns.js, useGetActiveUsers.js, useGetHashtagItems.js
└── utils/{schema.js, enums.js, noteStyles.js, index.js}
```

---

## 7. Building Blocks — Server

### Router (routes.ts)

`router.use(verifyToken)` + `checkRoleAuthOrPermisssion({ allowedRoles: [ADMIN, MANAGER, USER] })` global (sin permisos).

| Método | Ruta                | Middlewares                                                 | Handler               |
| ------ | ------------------- | ----------------------------------------------------------- | --------------------- |
| GET    | `/`                 | `validateQueryParams(NotesFilters)`                         | `getAllNotes`         |
| GET    | `/mentions/backlog` | —                                                           | `getMentionsBacklog`  |
| PATCH  | `/mentions/read`    | `validateSchema(MarkMentionsReadSchema)`                    | `markMentionsRead`    |
| POST   | `/`                 | `validateSchema(NoteCreate)`                                | `createNote`          |
| GET    | `/notesColumns`     | —                                                           | `getAllNotesColumns`  |
| PATCH  | `/noteColumn`       | `validateSchema(NoteColumnUpdate)`                          | `updateNoteColumId`   |
| PATCH  | `/:id/fav`          | `validatePathParam`                                         | `toggleFavorite`      |
| PATCH  | `/:id`              | `validatePathParam` → `validateSchema(NoteUpdate)`          | `updateNoteById`      |
| DELETE | `/:id`              | `validatePathParam`                                         | `deleteById`          |
| GET    | `/notesCount`       | `validateQueryParams(NotesFilters)`                         | `getAllNotesCount`    |
| GET    | `/:id/mentions`     | `validatePathParam`                                         | `getMentionsByNoteId` |
| GET    | `/hashtags`         | —                                                           | `getAllHashtags`      |
| POST   | `/hashtags`         | `validateSchema(CreateHashtagSchema)`                       | `createHashtag`       |
| PATCH  | `/hashtags/:id`     | `validatePathParam` → `validateSchema(HashtagUpdateSchema)` | `updateHashtag`       |
| DELETE | `/hashtags/:id`     | `validatePathParam`                                         | `deleteHashtag`       |

### Controller (controller.ts)

`getAllNotes(req.safeQuery, req.userId)` · `createNote(req.body, req.userId)` · `updateNoteById(id, req.body, req.userId)` · `deleteById(id)` · `updateNoteColumId(body)` · `toggleFavorite(id, req.userId)` · `getAllNotesCount(req.userId, scope)` · `getAllNotesColumns` · `getMentionsByNoteId(id)` · `getMentionsBacklog(req.userId)` · `markMentionsRead(req.userId, body.mentionIds?)` · hashtags CRUD.

### Service (service.ts)

- `getAllNotes(filters, userId, ...)`: delega en DAO con `scope`.
- `createNote(data, userId)`: `createdOn`, `color` (colorMapper), `createdBy=userId`; parsea menciones del contenido (`extractMentionIds`), filtra auto-menciones, `hasMentions`, guarda `mentions` y emite notificación SSE por cada mencionado; guarda hashtags.
- `updateNoteById(id, data, userId)`: 404 si no existe; si cambia `content`, re-sincroniza menciones (crea nuevas, filtra auto-menciones, notifica); `updatedOn`; si viene `isFavorite` gestiona favorito del usuario; hashtags.
- `updateNoteColumId({ id, columnId })`: cambia columna y recalcula color.
- `deleteById(id)`: borra la nota (cascada de menciones/hashtags/favoritos).
- `getMentionsBacklog(userId)`: menciones no leídas del usuario (`isRead=false`) con autor y nota.
- `markMentionsRead(userId, mentionIds?)`: marca indicadas (o todas las no leídas) del usuario; emite evento SSE de actualización.
- Hashtags: CRUD con `createdBy`; `name` único en BD.

### DAO (dao.ts)

- `getAllNotes`: `findMany` con `where` según `searchTerm` (contains), `statusCode`/columna, `hashtagId` (uno/varios), `isFavorite` (favoritos del usuario), `scope` (`mine` → `createdBy=userId`; `mixed` → `OR` creador/mencionado); includes de columna, favoritos, menciones, hashtags; mapea `isOwner`, `isFavorite`, `status` por nota.
- `getAllNotesCount(scope, userId)`: counts por columna.
- `createNote` (con favorito inicial si aplica), `updateNoteById` (sync favorito), `deleteRow`, `getNoteById`, `getColumnById`.
- `saveNoteMentions`, `getMentionsByNoteId`, `getUnreadMentionsForUser`, `markMentionsRead` (scope al usuario).
- Hashtags: `getAllHashtags`, `createHashtag`, `updateHashtag`, `deleteHashtag`, `getHashtagById`.

### Menciones (utils/mentionParser.ts)

Parsea `@usuario` del contenido y resuelve IDs de usuario activos; baseline de rendimiento versionado (`mentionParser.baseline.json`) y benchmark (`mentionParser.bench.ts`).

### Validación Joi (schemas/notes.joi.ts)

```ts
NotesFilters:       searchTerm? (1..100 allow ''), statusCode? (exact 3 allow ''),
                    hashtagId? (int | int[]), isFavorite? bool, scope? mine|mixed (default mine)
NoteCreate:         title ≤50 req, content ≤2000 req, columnId int >0 req,
                    hashtagIds? int[] ≤20, isFavorite? bool
NoteUpdate:         title?/content?/columnId?/hashtagIds?/isFavorite?; .min(1)
NoteColumnUpdate:   id req, columnId int >0 req
CreateHashtagSchema: name ≤50 req trim
HashtagUpdateSchema: name ≤50 (min1) — .min(1)
MarkMentionsReadSchema: mentionIds? int[]
```

---

## 8. Building Blocks — Client

### RTK Query (api/notesAPI.js)

`GET /notes/notesCount`, `GET /notes`, `GET /notes/notesColumns`, `PATCH /notes/noteColumn` (cambio de columna), `PATCH /notes/:id`, `POST /notes/`, `DELETE /notes/:id`, `GET /notes/mentions/backlog`, `PATCH /notes/mentions/read`, `GET /notes/:noteId/mentions`, `PATCH /notes/:noteId/fav`, `GET/POST /notes/hashtags`, `PATCH/DELETE /notes/hashtags/:id`.

### Página y componentes

- **pages/Notes.jsx**: tablero por columnas, filtros, diálogos, alertas; carga notas, conteos y columnas.
- **NotesColumn.jsx** (+ test UI): columna con sus notas.
- **NotesCard.jsx** (+ test UI): tarjeta de nota (título, extracto, menciones, favorito, acciones).
- **NotesCreateDialog.jsx / NotesEditDialog.jsx**: formulario de creación/edición con selector de hashtags y contenido con menciones.
- **NotesViewDialog.jsx**: vista de lectura.
- **NotesFilters.jsx** (+ test UI): búsqueda, columna/estado, hashtag, favoritos, alcance.
- **NotesHashtagCreator.jsx / NotesHashtagSelector.jsx** (+ test unit): crear/seleccionar hashtags.

### Hooks y utils

`useGetNoteColumns`, `useGetActiveUsers`, `useGetHashtagItems`; `schema.js` (Zod de nota y hashtags), `enums.js` (estados/columnas), `noteStyles.js` (colores/estilos por estado).

---

## 9. Modelo de Datos

### `notes` (schema.prisma:145-163)

| Columna       | Tipo      | Constraints / default    |
| ------------- | --------- | ------------------------ |
| `id`          | Int       | PK autoincrement         |
| `updatedOn`   | DateTime? | Timestamp(3)             |
| `createdOn`   | DateTime  | Timestamp(3)             |
| `title`       | String    | VarChar(50)              |
| `content`     | String    | VarChar(2000)            |
| `color`       | String    | VarChar(6)               |
| `columnId`    | Int       | FK → noteColumns.id      |
| `createdBy`   | Int       | FK → users.id — indexado |
| `hasMentions` | Boolean   | default false            |

### `mentions` (schema.prisma:165-179)

`id`, `noteId` FK (`onDelete: Cascade`), `mentionedUserId` FK users, `mentionedByUserId` FK users, `createdOn`, `isRead` default false; índices `[noteId, mentionedUserId]`, `[mentionedUserId, isRead]`.

### `hashtags` (schema.prisma:181-191)

`id`, `name` UNIQUE VarChar(50), `createdBy` FK users, `createdOn`, `updatedOn?`.

### `note_hashtags` (schema.prisma:193-201)

`noteId` FK (Cascade), `hashtagId` FK (Cascade), `createdOn`; `@@unique([noteId, hashtagId])`.

### `user_notes_favorites` (schema.prisma:203-211)

`noteId` FK (Cascade), `userId` FK, `createdOn`; `@@unique([noteId, userId])`, índice `[userId]`.

### `noteColumns` (schema.prisma:213-218)

`id`, `title` VarChar(15), `code` UNIQUE VarChar(3).

---

## 10. Contratos de API

Base `/api/v1` · Auth Bearer · CSRF en mutaciones. Roles permitidos: ADMIN, MANAGER, USER.

### `GET /notes`

Query (whitelist): `searchTerm?`, `statusCode?`, `hashtagId?` (uno o array), `isFavorite?`, `scope?` (`mine`|`mixed`, default `mine`).
`200` → lista de notas con columna, `isOwner`, `isFavorite`, menciones, hashtags.

### `GET /notes/notesCount`

Query `scope?`, `searchTerm?`... `200` → conteo por columna/estado.

### `GET /notes/notesColumns`

`200` → columnas del tablero.

### `POST /notes`

Body `NoteCreate`. `201` → nota creada (menciones notificadas) · `400` · `401` · `403`.

### `PATCH /notes/:id`

Body `NoteUpdate` (`.min(1)`). `200` → nota · `400` · `404` · (sin check de ownership: H-1).

### `PATCH /notes/noteColumn`

Body `{ id, columnId }`. `200` → nota movida · `400` · `404`.

### `PATCH /notes/:id/fav`

`200` → favorito alternado para el usuario · `404`.

### `DELETE /notes/:id`

`200` → eliminada · `404` · (sin check de ownership: H-1).

### `GET /notes/mentions/backlog`

`200` → menciones no leídas del usuario autenticado.

### `PATCH /notes/mentions/read`

Body `{ mentionIds?: number[] }` (omitido = todas). `200`.

### `GET /notes/:id/mentions`

`200` → menciones de la nota.

### `GET /notes/hashtags`

`200` → todos los hashtags.

### `POST /notes/hashtags`

Body `{ name (≤50 trim) }`. `201` · `400` · `409` (nombre duplicado no mapeado).

### `PATCH /notes/hashtags/:id` · `DELETE /notes/hashtags/:id`

`200` · `404`/`500` si no existe.

---

## 11. Validación

### Joi (Server) — `schemas/notes.joi.ts`

`allowUnknown:false`; `NoteUpdate` con `.min(1)`; hashtags trim y ≤50; filtros con `scope` default.

### Zod (Client) — `utils/schema.js`

Validaciones de título/contenido/hashtags y columna; los diálogos gestionan menciones como texto en el contenido (el selector de usuarios y el parser server-side resuelven las menciones).

**Mismatch conocido:** el cliente no hace pre-validación de menciones; nombres inexistentes se ignoran en el servidor (solo se crean menciones para usuarios activos existentes).

---

## 12. Seguridad

**Limpio (verificado):**

- Auth: `router.use(verifyToken)`.
- Authz de rol: ADMIN/MANAGER/USER; fail-closed en `verifyRole`.
- Path params validados (`validatePathParam`).
- Menciones: `markMentionsRead` limita a las menciones del usuario autenticado; backlog y `/:id/fav` usan `req.userId`.
- Validación de longitudes y límites (`hashtagIds` ≤20).
- Sin SQL crudo de usuario.

**Hallazgos:**

- **[HIGH] A01 (IDOR)** — `PATCH /notes/:id` y `DELETE /notes/:id` no comprueban que la nota pertenezca al usuario (ni rol). Cualquier usuario autenticado con rol USER puede editar o borrar notas ajenas conociendo el ID. `updateNoteColumId` (`PATCH /noteColumn`) tampoco valida ownership. Ver §13 H-1.
- **[MEDIUM] A04** — rate limiter general no registrado.
- **[MEDIUM] A01** — `GET /notes/:id/mentions` no valida que el solicitante tenga acceso a la nota (scope); expone menciones (IDs de usuarios) de notas ajenas.
- **[LOW] A01** — cualquier usuario con rol USER puede crear/editar/borrar hashtags globales (`/hashtags`), afectando a notas de otros.
- **[LOW] A01** — bypass admin en `verifyRole.ts` por `isAdmin`/`roleId===1`/`jwtId===1`.
- **[LOW] A04** — sin rate limit específico en escritura de notas.

---

## 13. Bugs y Deuda Técnica (estado real)

### CRITICAL / HIGH

**H-1 — IDOR en update/delete/move de notas** `[security/domain:invariant]`
`routes.ts` no aplica ownership; `service.updateNoteById` solo comprueba existencia (`getNoteById`), `deleteById` borra por ID sin usuario y `updateNoteColumId` mueve cualquier nota. El listado sí filtra por `scope`, pero las mutaciones no. Fix: comprobar `createdBy === userId || isOwner` (o rol privilegiado) antes de mutar; devolver 403/404; añadir tests de integración. Alternativa: limitar `scope: 'mine'` a escritura y permitir a admin/manager.

### MEDIUM

- **M-1** `[design]` — No hay permisos específicos de notas (`canViewNotes`, etc.): el router solo restringe por rol global (ADMIN/MANAGER/USER), por lo que un USER tiene las mismas capacidades que un MANAGER.
- **M-2** `[correctness]` — `getAllNotes`/`getAllNotesCount`: `scope` default `'mine'`; `mixed` incluye notas donde el usuario es mencionado. La UI debe enviar `scope` explícito para no ocultar notas del tablero compartido.
- **M-3** `[correctness]` — `updateNoteById` lanza `Error('Note not found')` (500) en lugar de 404 cuando la nota no existe.
- **M-4** `[domain:invariant]` — `hashtags.name` duplicado no mapeado a 409 (P2002).
- **M-5** `[design]` — Hashtags globales sin ownership; borrar un hashtag lo elimina de todas las notas (cascada).

### LOW / NIT

- **LOW** — `notes.joi.ts`: `NoteColumnUpdate.id` se valida en body en lugar de path; el cliente llama `PATCH /notes/noteColumn`.
- **LOW** — `colorMapper`: el color se recalcula por columna al crear/mover; si la columna cambia de título, no se recalcula en BD.
- **LOW** — `mentionParser`: nombres duplicados o parciales dependen de `extractMentionIds`; existen baseline/bench para rendimiento, sin límite explícito de menciones por nota.
- **LOW** — `DELETE /hashtags/:id`: P2025 no mapeado a 404.
- **NIT** — `utils/index.ts` y `components/index.js` re-exportan sin tipos.

### Reglas de negocio (invariantes)

| #   | Regla                                                          | Cumple?                         |
| --- | -------------------------------------------------------------- | ------------------------------- |
| R1  | `title` ≤50 y `content` ≤2000                                  | ✅ Joi + BD                     |
| R2  | `scope=mine` solo notas propias; `mixed` propias + mencionadas | ✅ DAO listado                  |
| R3  | Auto-menciones excluidas                                       | ✅ service                      |
| R4  | Cada mención notifica/queda en backlog del mencionado          | ✅ service + SSE + `isRead`     |
| R5  | Marcar leídas solo afecta al usuario autenticado               | ✅ service                      |
| R6  | Hashtag `name` único                                           | ✅ BD (sin mapeo 409)           |
| R7  | Favorito por usuario                                           | ✅ `@@unique([noteId,userId])`  |
| R8  | Solo el creador (o admin/manager) puede editar/borrar          | ❌ H-1                          |
| R9  | Permisos granulares por acción                                 | ❌ solo rol global (M-1)        |
| R10 | Nota inexistente → 404                                         | ❌ update lanza Error 500 (M-3) |

---

## 14. Cobertura y Tests

- **Server**: `notes-mentions.unit.test.ts`, `utils/mentionParser.unit.test.ts`, `utils/notes-mentions.unit.test.ts`, `utils/mentionParser.bench.ts`.
- **Client**: `NotesCard.ui.test.jsx`, `NotesColumn.ui.test.jsx`, `NotesFilters.ui.test.jsx`, `NotesHashtagSelector.unit.test.jsx`.
- **E2E**: sin spec propia.

---

## 15. Seguridad y Permisos (detalle)

Roles permitidos en todo el router: `ADMIN`, `MANAGER`, `USER`. No hay permisos seedeados específicos de notas. `verifyRole`: ADMIN bypass; no-admin requiere rol permitido (fail-closed). Las menciones usan `req.userId`; `PATCH /:id` y `DELETE /:id` no validan ownership (H-1).

---

## 16. Glosario

| Término           | Definición                                                |
| ----------------- | --------------------------------------------------------- |
| **noteColumns**   | Columnas del tablero (código de 3 chars + título)         |
| **scope**         | `mine` (propias) / `mixed` (propias + mencionadas)        |
| **mention**       | Referencia `@usuario` en el contenido, notificada por SSE |
| **hashtag**       | Etiqueta global asociada a notas (`name` único)           |
| **note_hashtags** | Tabla puente N:M                                          |
| **favorite**      | Marca por usuario en `user_notes_favorites`               |

---

## 17. Apéndices

### Archivos

```
SERVER: notes/{routes,controller,service,dao,types}.ts, schemas/notes.joi.ts,
        utils/{mentionParser,colorMapper,index}.ts + tests/baseline/bench
CLIENT: notes/{api/notesAPI.js, pages/Notes.jsx, components/*, hooks/*,
        utils/{schema,enums,noteStyles,index}} + tests UI/unit
```

### Middleware Stack (global, app.ts)

`helmet` → `permissions-policy` → `express.urlencoded` → `express.json` → `cookieParser` → `cors` → `telemetry` → `csrfConditional` en `/api/v1` → rutas → 404 → `sentry` → `errorHandler`. Router de notes: `verifyToken` + RBAC de rol global; Joi por ruta.

### Referencias

- `docs/application-context.md` §4, §8
- `apps/server/prisma/schema.prisma:145-218`
- `docs/architecture/sse-notification-guide.md`
