# Módulo: Events (Eventos) — Server + Client

> Documentación técnica **actualizada** del módulo **Events**.
> arc42 / C4 / IEEE 1016 · End-to-end (frontend → backend).
> Backend: `apps/server/src/modules/events/` (TypeScript, incluye `attendee/`). Client: `apps/client/src/modules/events/`.
> **Estado real**: CRUD con soft delete/restore, RSVP con cupo y lista de espera, exportación iCal y recordatorios 24h/1h operativos. Última revisión: 2026-12-28.

---

## 1. Metadatos

| Campo            | Valor                                                                     |
| ---------------- | ------------------------------------------------------------------------- |
| **Módulo**       | `events` (+ sub-módulo `attendee`/RSVP)                                   |
| **Estado real**  | Operativo (capacidad, waitlist, auditoría RSVP, iCal, recordatorios)      |
| **Path Server**  | `apps/server/src/modules/events/` (`.ts`)                                 |
| **Path Client**  | `apps/client/src/modules/events/` (`.jsx`, `.js`)                         |
| **Base URL API** | `/api/v1/events`                                                          |
| **Mounted at**   | `apps/server/src/routes/v1/index.ts:36` → `router.use('/events', events)` |

---

## 2. Introducción y Objetivos

Gestión de **eventos corporativos**: título, descripción, ponente, fecha, hora inicio/fin, tipo (`eventTypes`), modalidad (`ONLINE`/`IN_PERSON`/`HYBRID`) con `meetingUrl`/`location`, cupo (`capacity`, 0 = ilimitado), `attendeeCount`, recordatorios (`remindersEnabled`, sellos `reminder24hSentAt`/`reminder1hSentAt`), **soft delete** (`deletedAt`/`deletedBy`) con restore y **exportación iCal** (RFC 5545). Incluye **RSVP**: registro/cancelación de asistente, lista de espera FIFO, promoción por cambios de cupo, cambio de estado por admin y **log de auditoría** (`registration_log`).

**Funcionalidades previstas:**

- Listado paginado con búsqueda, filtros por tipo/fechas/ponente/estado (`upcoming`/`past`/`all`) y `showDeleted` (solo ADMIN).
- Alta, edición parcial (con lógica de cupo/restore/recordatorios) y soft delete.
- Restore (`POST /:id/restore` y PATCH con `deletedAt: null`).
- Export iCal individual y masivo.
- RSVP: `POST/DELETE /:eventId/register`, `GET /:eventId/attendees`, `PATCH /:eventId/attendees/:attendeeId`.
- Recordatorios por scheduler (24h y 1h antes, respeta opt-out de usuario en `settings.remindersEnabled`).

**Funcionalidades operativas hoy:** todas las anteriores.

---

## 3. Contexto y Alcance

```
[User/Manager/Admin] ──JWT──▶ events ──▶ /api/v1/events
                                 ├── N:1 ──▶ eventTypes (eventTypeId)
                                 ├── N:1 ──▶ users (createdBy/updatedBy/deletedBy)
                                 ├── 1:N ──▶ attendees (UNIQUE eventId+userId)
                                 └── 1:N ──▶ registration_log (auditoría RSVP)
```

**In-Scope**: CRUD de eventos, soft delete/restore, iCal, RSVP con cupo/waitlist/auditoría, recordatorios, RBAC.
**Out-of-Scope**: invitaciones por email, calendarios recurrentes, check-in presencial, encuestas post-evento, streaming.

---

## 4. Restricciones

| ID   | Restricción                                                                                                                                                         |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C-01 | PostgreSQL + Prisma ORM                                                                                                                                             |
| C-02 | Express + React + RTK Query                                                                                                                                         |
| C-03 | `verifyToken` en todo el router                                                                                                                                     |
| C-04 | Roles: ADMIN, MANAGER, USER + permisos `canView/create/edit/deleteEvents`, `canRegisterForEvent`, `canCancelRegistration`, `canViewAttendees`, `canManageAttendees` |
| C-05 | `title` ≤100, `description` ≤200, `speaker` ≤50, `startTime`/`endTime` `HH:mm` y `startTime < endTime`                                                              |
| C-06 | Modalidad: `ONLINE` exige `meetingUrl` y prohíbe `location`; `IN_PERSON` al revés; `HYBRID` exige ambos                                                             |
| C-07 | `capacity` ≥0 (0 ilimitado); no puede bajar de `attendeeCount`                                                                                                      |
| C-08 | RSVP: un registro por `(eventId, userId)`; capacidad llena → `WAITLIST`; transición validada por `stateMachine`                                                     |
| C-09 | Soft delete: `deletedAt`/`deletedBy`; `showDeleted` solo ADMIN                                                                                                      |
| C-10 | Paginación con `getSafePagination`/`page`+`limit` cap 100                                                                                                           |

---

## 5. Stack Tecnológico

Express, Prisma (`$queryRaw`, `$transaction`, locks), PostgreSQL, Joi, React, RTK Query, React Hook Form + Zod, date-fns, react-i18next, shadcn/ui, TanStack Table, `ical-generator` + `@touch4it/ical-timezones`, SSE (notificaciones), scheduler propio.

---

## 6. Arquitectura del Módulo

```
apps/server/src/modules/events/
├── routes.ts                    # 9 rutas de eventos + montaje attendee
├── controller.ts                # handlers (listado, create, update, delete, restore, iCal)
├── service.ts                   # validaciones de modalidad, cupo, restore, promoción, reminders reset
├── dao.ts                       # listados raw + count, soft delete/restore, update
├── businessTimeZone.ts (+ test) # cálculo de estado upcoming/past en TZ de negocio
├── exportService.ts (+ test)    # generación .ics individual y masivo
├── stateMachine.ts (+ test)     # transiciones RSVP (CONFIRMED/WAITLIST/CANCELLED)
├── types.ts
├── schemas/events.joi.ts, schemas/event-rsvp.ts
├── attendee/                    # controller, service, dao, routes, types, fixtures + 5 unit tests
└── *.unit.test.ts               # 20+ tests unitarios (listados, update, soft-delete, restore, reminders, iCal...)

apps/client/src/modules/events/
├── api/eventsAPI.js (+ unit test)
├── pages/Events.jsx
├── components/EventList.jsx, EventDialog.jsx, EventFiltersForm.jsx,
│             AttendButton.jsx, AttendeeList.jsx, AttendeeListDialog.jsx, AttendeeStatus.jsx
├── constants.js, utils/{schema.js,enums.js,helpers.jsx,index.js} (+ tests)
└── *.ui.test.jsx                # 8+ tests UI (lista, filtros, diálogo, RSVP, asistentes)
```

---

## 7. Building Blocks — Server

### Router (routes.ts)

Middleware global: `router.use(verifyToken)`.

| Método | Ruta           | Middlewares                                                                                              | Handler            |
| ------ | -------------- | -------------------------------------------------------------------------------------------------------- | ------------------ |
| POST   | `/`            | RBAC `{ADMIN,MANAGER,USER + canCreateEvents}` → `validateSchema(EventsCreateSchema)`                     | `createEvent`      |
| GET    | `/eventTypes`  | RBAC `{ADMIN,MANAGER,USER + canViewEvents}`                                                              | `getAllEventTypes` |
| GET    | `/`            | RBAC `{ADMIN,MANAGER,USER + canViewEvents}` → `validateQueryParams(EventsFilters)`                       | `getAllEvents`     |
| GET    | `/export/ical` | RBAC `{ADMIN,MANAGER,USER + canViewEvents}` → `validateQueryParams(EventsExportSchema)`                  | `exportEventsIcal` |
| GET    | `/:id/ical`    | RBAC `{ADMIN,MANAGER,USER + canViewEvents}` → `validatePathParam`                                        | `exportEventIcal`  |
| PATCH  | `/:id`         | RBAC `{ADMIN,MANAGER,USER + canEditEvents}` → `validatePathParam` → `validateSchema(EventsUpdateSchema)` | `updateEventById`  |
| DELETE | `/:id`         | RBAC `{ADMIN,MANAGER,USER + canDeleteEvents}` → `validatePathParam`                                      | `deleteEventById`  |
| POST   | `/:id/restore` | RBAC `{ADMIN,MANAGER,USER + canDeleteEvents}` → `validatePathParam`                                      | `restoreEventById` |

Sub-router `attendee/` montado en `/:eventId` (hereda `verifyToken`):

| Método | Ruta                              | Middlewares                                                                                                                        | Handler                |
| ------ | --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| POST   | `/:eventId/register`              | RBAC `{ADMIN,MANAGER,USER + canRegisterForEvent}` → `validateNumericPathParam('eventId')`                                          | `registerForEvent`     |
| DELETE | `/:eventId/register`              | RBAC `{ADMIN,MANAGER,USER + canCancelRegistration}` → `validateNumericPathParam('eventId')`                                        | `cancelRegistration`   |
| GET    | `/:eventId/attendees`             | RBAC `{ADMIN,MANAGER + canViewAttendees}` → `validateNumericPathParam('eventId')` → `validateQueryParams(AttendeeListQuerySchema)` | `listEventAttendees`   |
| PATCH  | `/:eventId/attendees/:attendeeId` | RBAC `{ADMIN,MANAGER + canManageAttendees}` → `validateNumericPathParam` x2 → `validateSchema(UpdateAttendeeStatusSchema)`         | `updateAttendeeStatus` |

### Controller (controller.ts)

- `getAllEvents(req.safeQuery, req.userRole, req.userId)`: si `showDeleted=true` y no es ADMIN → 403; delega al service.
- `createEvent(req.body, req.userId)` → `201`.
- `getAllEventTypes` → `200`.
- `updateEventById(id, req.body, req.userId)` → `200` (incluye rama restore si `deletedAt: null`).
- `deleteEventById(id, req.userId)`: 409 si hay conflicto de dominio; soft delete.
- `restoreEventById(id, req.userId)` → `200`.
- `exportEventIcal` / `exportEventsIcal`: `text/calendar` con `Content-Disposition`; 404 si no existe.

### Service (service.ts)

- `validateEventModality`: reglas por modalidad (`meetingUrl`/`location`).
- `createEvent`: normaliza `startTime`/`endTime` a `Date` (TIME(0)), `createdBy`, `createdOn`, `attendeeCount=0`; DAO.
- `getAllEvents`: filtros (búsqueda, tipo, rango fechas, ponente, estado `upcoming`/`past`/`all` calculado con `businessTimeZone`), `showDeleted` solo ADMIN; paginación.
- `updateEventById(id, data, userId)`: valida existencia; si cambian fecha/hora resetea `reminder24hSentAt/1hSentAt`; valida `capacity >= attendeeCount`; validación parcial de franja horaria contra valores persistidos; si restaura (`deletedAt: null`) usa `restoreEventOnPatch`; si sube cupo o lo pasa a ilimitado promueve waitlist FIFO (`promoteWaitlistAfterCapacityChange`); `updatedBy`.
- `deleteEventById(id, userId)`: soft delete (`deletedAt`, `deletedBy`); errores de dominio → 409.
- `restoreEventById(id, userId)`: restaura y devuelve evento formateado.
- `formatEventResponse`: horas `HH:mm`.

### DAO (dao.ts)

`getAllEvents` (`$queryRaw` + joins a `eventTypes`/usuarios + count), `createEvent`, `updateEventById` (parcial), `softDeleteEventById`, `restoreEventById`, `getEventById`/`getEventByIdRaw`, helpers de filtros. `events` tiene índices por `eventDate` y `modality`.

### RSVP (attendee/)

- `register(eventId, userId)`: 404 evento inexistente/eliminado; evento en pasado → error; ya registrado `CONFIRMED`/`WAITLIST` → conflicto; si `capacity === 0` o hay cupo → `CONFIRMED` (optimistic lock/transacción sobre `attendeeCount`); si lleno → `WAITLIST`; crea `registration_log`.
- `cancel(eventId, userId)`: transición vía `canTransition`; si cancelaba `CONFIRMED` decrementa y promueve waitlist FIFO en transacción; log de auditoría.
- `listAttendees(eventId, status?)`: paginado/filtrable por estado.
- `updateAttendeeStatus(eventId, attendeeId, newStatus, actorId)`: valida transición, bloquea fila de evento, comprueba cupo si pasa a `CONFIRMED`, log con `changedBy`.
- `promoteFromWaitlist`: promoción FIFO con auditoría (`WAITLIST_PROMOTED`).

### Export iCal (exportService.ts)

`generateIcalCalendar` con `ical-generator`, `VTIMEZONE` (`@touch4it/ical-timezones`), evento individual (`exportEventIcal`) o activos con filtros `startDate`/`endDate`/`eventType` (`exportEventsIcal`).

### Recordatorios (scheduler)

`apps/server/src/scheduler/{index,reminders,reminderWorker}.ts`: busca eventos con `remindersEnabled=true` y sellos pendientes próximos a 24h/1h, excluye usuarios con `settings.remindersEnabled=false`, envía notificación SSE y sella `reminder24hSentAt`/`reminder1hSentAt`. Rescheduling resetea sellos.

### Validación Joi (schemas/events.joi.ts)

```ts
EventsCreateSchema: title ≤100 req, description ≤200 req, speaker? ≤50, startTime/endTime HH:mm req
                    (start < end custom), eventDate date req, type int req, capacity? int ≥0,
                    remindersEnabled? bool, modality ONLINE|IN_PERSON|HYBRID req, meetingUrl/location condicionales
EventsUpdateSchema: todos opcionales + reglas condicionales; deletedAt {date|null}, deletedBy any
EventsFilters:      searchQuery?, page (default 1), limit (default 20, ≤100), showDeleted?,
                    type?, dateFrom?, dateTo?, speaker?, status upcoming|past|all?
EventsExportSchema: startDate?/endDate? (iso, end ≥ start), eventType? ≤3
schemas/event-rsvp.ts: UpdateAttendeeStatusSchema, AttendeeListQuerySchema
```

---

## 8. Building Blocks — Client

### RTK Query (api/eventsAPI.js)

`getAllEvents` (`GET /events`), `getAllEventTypes` (`GET /events/eventTypes`), `createEvent` (`POST /events/`), `updateEventById` (`PATCH /events/:id`), `deleteEventById` (`DELETE /events/:id`), `registerForEvent` (`POST /events/:eventId/register`), `cancelRegistration` (`DELETE /events/:eventId/register`), `getEventAttendees` (`GET /events/:eventId/attendees`), `updateAttendeeStatus` (`PATCH /events/:eventId/attendees/:attendeeId`). **No expone** los endpoints de restore ni iCal.

### Página y componentes

- **pages/Events.jsx**: listado paginado, búsqueda, filtros, diálogo; hooks internos `useEventsData`/`useEventsQueryState`.
- **EventList.jsx**: tarjetas/lista de eventos con acciones (editar, eliminar, asistir, asistentes); tests de comportamiento/modalidad i18n.
- **EventDialog.jsx**: formulario con tipo, fecha, horas, modalidad, `meetingUrl`/`location`, cupo, `remindersEnabled`.
- **EventFiltersForm.jsx**: búsqueda, tipo, estado, ponente, rango de fechas.
- **AttendButton.jsx**: registro/cancelación RSVP con estado.
- **AttendeeList.jsx / AttendeeListDialog.jsx / AttendeeStatus.jsx**: listado de asistentes y cambio de estado (admin/manager).

### Utils

- `schema.js`: Zod con validaciones de modalidad (online requiere URL, in-person localización; híbrido ambos; edición permite legacy), fecha Date, `remindersEnabled`.
- `enums.js` / `constants.js`: modalidades, estados de asistente, estados de evento.
- `helpers.jsx`: formateo de fechas/horas y etiquetas.

---

## 9. Modelo de Datos

### `events` (schema.prisma:273-318)

| Columna                                  | Tipo          | Constraints / default             |
| ---------------------------------------- | ------------- | --------------------------------- |
| `id`                                     | Int           | PK autoincrement                  |
| `title`                                  | String        | VarChar(100)                      |
| `description`                            | String        | VarChar(200)                      |
| `speaker`                                | String?       | VarChar(50)                       |
| `startTime`/`endTime`                    | DateTime      | Time(0)                           |
| `eventDate`                              | DateTime      | Timestamp(3) — indexado           |
| `modality`                               | EventModality | default `IN_PERSON` — indexado    |
| `meetingUrl`                             | String?       | VarChar(500)                      |
| `location`                               | String?       | VarChar(200)                      |
| `eventTypeId`                            | Int           | FK → eventTypes.id                |
| `capacity`                               | Int           | default 0 (0 = ilimitado)         |
| `attendeeCount`                          | Int           | default 0 (contador de CONFIRMED) |
| `remindersEnabled`                       | Boolean       | default true                      |
| `reminder24hSentAt` / `reminder1hSentAt` | DateTime?     | sellos de envío                   |
| `createdBy`                              | Int           | FK → users.id                     |
| `createdOn`                              | DateTime      | Timestamp(3)                      |
| `updatedBy`                              | Int?          | FK → users.id                     |
| `updatedOn`                              | DateTime?     | Timestamp(3)                      |
| `deletedAt`                              | DateTime?     | soft delete                       |
| `deletedBy`                              | Int?          | FK → users.id                     |

### `attendees` (schema.prisma:320-336)

`id`, `eventId` FK (`onDelete: Restrict`), `userId` FK, `status AttendeeStatus` default `CONFIRMED`, `createdAt`, `updatedAt`; `@@unique([eventId, userId])`, índices `[eventId, status]`, `[userId]`.

### `registration_log` (schema.prisma:338-354)

`id`, `attendeeId` FK (`onDelete: Restrict`), `eventId` FK, `previousStatus?`, `newStatus`, `changedBy?` FK users, `createdOn`; índices `[eventId, createdOn]`, `[attendeeId]`.

### Enums y catálogo

`EventModality`: `ONLINE`, `IN_PERSON`, `HYBRID`. `AttendeeStatus`: `CONFIRMED`, `WAITLIST`, `CANCELLED`. `eventTypes` (catálogo por `code`/`description`, FK `eventTypeId`).

---

## 10. Contratos de API

Base `/api/v1` · Auth Bearer · CSRF en mutaciones.

### `GET /events`

Query: `searchQuery?`, `page?` (default 1), `limit?` (default 20, ≤100), `showDeleted?` (solo ADMIN; si no → 403), `type?`, `dateFrom?`, `dateTo?`, `speaker?`, `status?` (`upcoming|past|all`).
`200` → `{ dataList, total }`.

### `GET /events/eventTypes`

`200` → catálogo de tipos de evento.

### `POST /events`

Body `EventsCreateSchema` (ver §7). `201` → evento · `400` Joi/modalidad · `401` · `403`.

### `PATCH /events/:id`

Body parcial `EventsUpdateSchema`; admite `{ deletedAt: null }` para restore. `200` → evento · `400` (modalidad/cupo/franja) · `403` · `404`.

### `DELETE /events/:id`

Soft delete. `200` · `403` · `404` · `409` (conflicto de dominio).

### `POST /events/:id/restore`

`200` → restaurado · `403` · `404`.

### `GET /events/:id/ical` y `GET /events/export/ical`

`200 text/calendar` (adjunto `.ics`) · `403` · `404`.

### `POST /events/:eventId/register`

Self-service (`canRegisterForEvent`). `201` → asistente (`CONFIRMED` o `WAITLIST`) · `400` (evento pasado) · `404` · `409` (ya registrado).

### `DELETE /events/:eventId/register`

Self-service. `200` → cancelado (y posible promoción) · `404` · `409` (transición inválida).

### `GET /events/:eventId/attendees`

ADMIN/MANAGER + `canViewAttendees`. Query `status?`, paginación. `200` → `{ data, total, page, limit, totalPages }` (cada attendee incluye `user: { id, name, email }`).

### `PATCH /events/:eventId/attendees/:attendeeId`

ADMIN/MANAGER + `canManageAttendees`. Body `{ status: CONFIRMED|WAITLIST|CANCELLED }`. `200` · `400` (transición inválida/sin cupo) · `404`.

---

## 11. Validación

### Joi (Server)

`EventsCreateSchema`/`EventsUpdateSchema`: modalidad condicional, `startTime < endTime`, longitudes; filtros con defaults; export con `endDate >= startDate`. `allowUnknown:false`.

### Zod (Client) — `utils/schema.js`

Enums de modalidad, fecha válida, reglas condicionales de `meetingUrl`/`location` (en edición tolera legacy: `IN_PERSON` sin location o `HYBRID` sin location), `remindersEnabled?`.

**Mismatch conocido (M-1):** en `HYBRID` el servidor exige `meetingUrl` y `location`; el cliente en modo edición permite `location` vacío (solo exige `meetingUrl`) → el PATCH puede ser rechazado por Joi si el evento híbrido no tiene location.

---

## 12. Seguridad

**Limpio (verificado):**

- Auth: `router.use(verifyToken)` (también heredado por el sub-router attendee).
- Authz: RBAC por endpoint; mutaciones/lista de asistentes restringidas; `showDeleted` solo ADMIN; fail-closed.
- Auditoría RSVP: `registration_log` con `changedBy`; transiciones validadas por state machine.
- Concurrencia: transacciones y lock para cupo/contador/promoción.
- `$queryRaw` parametrizado.
- iCal: solo eventos activos; sin inyección de campos libres en el `.ics` (ical-generator escapa).
- Path params validados (`validatePathParam`, `validateNumericPathParam`).

**Hallazgos:**

- **[LOW] A01** — bypass admin en `verifyRole.ts` por `isAdmin`/`roleId===1`/`jwtId===1`.
- **[MEDIUM] A04** — rate limiter general no registrado.
- **[LOW] A01** — `DELETE /:id` es soft delete (bien), pero no hay trazabilidad de restauraciones más allá de `updatedBy/updatedOn`.
- **[LOW] A04** — export iCal expone datos del evento a cualquier rol con `canViewEvents` (incluye USER); aceptable por diseño.

---

## 13. Bugs y Deuda Técnica (estado real)

### CRITICAL / HIGH

Ninguno identificado.

### MEDIUM

- **M-1** `[correctness]` — Divergencia de validación `HYBRID` en edición: cliente permite `location` ausente y servidor lo exige; editar un evento híbrido sin `location` devuelve 400 aunque la UI no lo marque.
- **M-2** `[design]` — Sin endpoint `GET /events/:id` (solo listado); el detalle se resuelve desde el listado. La UI tampoco expone `restore` ni la exportación iCal (solo API).
- **M-3** `[correctness]` — `updateEventById`: la validación parcial `startTime < endTime` combina dato nuevo con persistido, pero un update solo de `eventDate` no revalida en el service (delegado a Joi de fecha, sin hora); correcto, aunque el cálculo de estado `upcoming/past` depende de TZ de negocio (`businessTimeZone.ts`) y puede diferir de la TZ del cliente.
- **M-4** `[correctness]` — `EventsFilters.limit` permite `page`/`limit` muy altos en Joi (`page` hasta 2147483647); el cap real depende del DAO/getSafePagination.
- **M-5** `[design]` — `PATCH /:id` con `deletedAt: null` permite restore sin el rol/permiso de restore dedicado (usa `canEditEvents`), mientras `POST /:id/restore` usa `canDeleteEvents`; dos caminos con permisos distintos.

### LOW / NIT

- **LOW** — `EventDialog` cliente y servidor validan modalidad con reglas distintas (M-1).
- **LOW** — `eventsAPI.js` no cubre restore/iCal; funcionalidad solo API.
- **LOW** — `speaker` usa `.empty('')` en create pero `.allow('')` en update (inconsistente: update puede guardar `''`).
- **LOW** — `eventTypes` es catálogo de solo lectura sin endpoint de gestión.
- **NIT** — `schemas/events.joi.ts` mantiene mensajes custom complejos por la API de Joi 17.
- **NIT** — Muchos tests unitarios por archivo (buena cobertura) pero nombres largos y fixtures duplicados.

### Reglas de negocio (invariantes)

| #   | Regla                                                                                                | Cumple?                                             |
| --- | ---------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| R1  | `startTime < endTime` validado en create y en update combinado                                       | ✅                                                  |
| R2  | Reglas de modalidad (`meetingUrl`/`location`)                                                        | ✅ servidor; ⚠️ cliente divergente en edición (M-1) |
| R3  | `capacity` no baja de `attendeeCount`                                                                | ✅ `assertCapacityNotBelowAttendees`                |
| R4  | Capacidad llena → `WAITLIST`; subir cupo/ilimitado promueve FIFO                                     | ✅                                                  |
| R5  | Un registro por `(eventId, userId)`                                                                  | ✅ UNIQUE + checks                                  |
| R6  | Transiciones RSVP válidas                                                                            | ✅ `stateMachine`                                   |
| R7  | Auditoría de cada transición RSVP                                                                    | ✅ `registration_log`                               |
| R8  | Soft delete con `deletedAt/deletedBy`; `showDeleted` solo ADMIN                                      | ✅                                                  |
| R9  | Restore disponible                                                                                   | ✅ `POST /:id/restore` y PATCH `deletedAt:null`     |
| R10 | Recordatorios 24h/1h respetan `remindersEnabled` del evento y del usuario; reschedule resetea sellos | ✅ scheduler + service                              |
| R11 | Export iCal RFC 5545 con VTIMEZONE                                                                   | ✅ `exportService`                                  |
| R12 | `createdBy`/`updatedBy` desde token                                                                  | ✅ controller/service                               |

---

## 14. Cobertura y Tests

- **Server**: amplia suite unitaria (controller delete/restore/update/iCal, DAO combined-filters/soft-delete/status-timezone/update-type/user-status, service combined-filters/reminders/restore/soft-delete/update-capacity/update-times/update-type/update-audit/user-status, validation, helpers, state machine, businessTimeZone, exportService, attendee RSVP admin/audit/cancel/promote/register).
- **Client**: `eventsAPI.unit.test.js`, `helpers.unit.test.js`, `schema.unit.test.js`; UI: `EventList` (ui/behavior/attend/modality-i18n), `EventDialog`, `EventFiltersForm` (x2), `AttendButton`, `AttendeeList`, `AttendeeStatus`, páginas `Events` (actions/attend/attendees/filters).
- **E2E**: specs de eventos/RSVP en `e2e/` (ver `openspec/changes/add-event-rsvp`, `events-model-hardening`, `add-ical-export`, `add-event-reminders`).

---

## 15. Seguridad y Permisos (detalle)

Permisos: `canViewEvents`, `canCreateEvents`, `canEditEvents`, `canDeleteEvents`, `canRegisterForEvent`, `canCancelRegistration`, `canViewAttendees`, `canManageAttendees`. Roles `ADMIN`, `MANAGER`, `USER` según endpoint; `GET /attendees` y `PATCH /attendees/:id` excluyen USER. `showDeleted` solo ADMIN (controller). `verifyRole`: ADMIN bypass; fail-closed. El cliente muestra botones de asistencia/gestión según datos de usuario/rol.

---

## 16. Glosario

| Término              | Definición                                       |
| -------------------- | ------------------------------------------------ |
| **AttendeeStatus**   | CONFIRMED / WAITLIST / CANCELLED                 |
| **capacity**         | Cupo máximo de CONFIRMED; 0 = ilimitado          |
| **attendeeCount**    | Contador desnormalizado de CONFIRMED             |
| **Soft delete**      | `deletedAt`/`deletedBy`; recuperable con restore |
| **Waitlist FIFO**    | Promoción automática de WAITLIST al liberar cupo |
| **registration_log** | Auditoría de cambios de estado RSVP              |
| **VTIMEZONE**        | Componente iCal para hora local de negocio       |

---

## 17. Apéndices

### Archivos

```
SERVER: events/{routes,controller,service,dao,types,businessTimeZone,exportService,stateMachine}.ts,
        schemas/{events.joi,event-rsvp}.ts, attendee/{routes,controller,service,dao,types,rsvp-fixtures}.ts,
        20+ unit tests
CLIENT: events/{api/eventsAPI.js, pages/Events.jsx, components/*, constants.js,
        utils/{schema,enums,helpers,index}} + 16 tests
```

### Middleware Stack (global, app.ts)

`helmet` → `permissions-policy` → `express.urlencoded` → `express.json` → `cookieParser` → `cors` → `telemetry` → `csrfConditional` en `/api/v1` → rutas → 404 → `sentry` → `errorHandler`. Router de events: `verifyToken` global + RBAC/Joi por ruta; sub-router attendee hereda. Scheduler de recordatorios: `scheduler/index.ts` + `reminderWorker.ts`.

### Referencias

- `docs/application-context.md` §4, §8
- `apps/server/prisma/schema.prisma:273-354`
- `docs/architecture/sse-notification-guide.md`
- `openspec/changes/{add-event-rsvp,events-model-hardening,add-ical-export,add-event-reminders}/`
