# Módulo: Events (Server + Client)

> Documentación técnica del módulo **Events**. arc42 / C4 / IEEE 1016.
> Backend: `apps/server/src/modules/events/`. Client: `apps/client/src/modules/events/`.
> Última actualización: 2026-12-28 (`events-model-hardening` §1–§7 implementadas; §8–§9 pendientes de verificación).

---

## 1. Metadatos

| Campo             | Valor                                                      |
| ----------------- | ---------------------------------------------------------- |
| **Módulo**        | `events`                                                   |
| **Estado**        | Released (hardening en progreso: `events-model-hardening`) |
| **Path Server**   | `apps/server/src/modules/events/`                          |
| **Path Client**   | `apps/client/src/modules/events/`                          |
| **Base URL API**  | `/api/v1/events`                                           |
| **Prisma models** | `events`, `eventTypes`, `attendees`, `registration_log`    |

---

## 2. Introducción y Objetivos

Gestión de eventos (calendario) con tipos, horarios, modalidad (presencial/online/híbrido), capacidad, registro de asistentes (RSVP) con lista de espera y auditoría. Soft-delete con restore.

Funcionalidades:

- CRUD de eventos con validación de modalidad (campos requeridos según modalidad), longitudes (title ≤ 100, speaker ≤ 50) y rango horario (create y PATCH parcial)
- Filtros combinados: búsqueda, tipo, rango de fechas, speaker, status (upcoming/past), modalidad, soft-delete
- Paginación server-side
- RSVP: registro, cancelación, promoción FIFO desde waitlist, idempotencia, auditoría; `AttendButton` por evento en la UI
- Soft-delete con restore vía `POST /:id/restore` (además de PATCH `deletedAt: null` por compatibilidad)
- Edición de capacidad: rechaza `capacity < attendeeCount` y promueve waitlist FIFO al subirla
- Calendario frontend integrado con colores por tipo

---

## 3. Contexto y Alcance

```text
[Admin / Manager / User]
      |
[Events Module] <--CRUD + RSVP--> [/api/v1/events]
      |
      |-- N:1 --> [eventTypes]
      |-- N:1 --> [users] (createdBy/updatedBy/deletedBy)
      |-- 1:N --> [attendees] (status CONFIRMED/WAITLIST/CANCELLED)
      |-- 1:N --> [registration_log] (auditoría de transiciones)
```

**In-Scope**: CRUD eventos, filtros, paginación, soft-delete/restore, RSVP con capacidad/waitlist, calendario.

**Out-of-Scope**: eventos recurrentes. Notificaciones, exportación iCal y SSE ya están implementados (`add-event-reminders`, `add-ical-export`, `add-sse-notification-infrastructure`); la task 5.4 notifica por SSE al promocionar desde waitlist (`event:waitlist-promoted`) y al soft-delete de un evento (`event:cancelled`).

---

## 4. Restricciones

| ID   | Restricción                                       |
| ---- | ------------------------------------------------- |
| C-01 | PostgreSQL + Prisma ORM                           |
| C-02 | Express.js + React + RTK Query                    |
| C-03 | JWT + `verifyToken` obligatorio                   |
| C-04 | `startTime`/`endTime` como Time(0) sin timezone   |
| C-05 | Paginación requerida (lanza error si `take <= 0`) |
| C-06 | `capacity = 0` significa "ilimitado"              |

---

## 5. Stack Tecnológico

Express, Prisma, PostgreSQL, React, RTK Query, Joi (server), Zod (client), react-hook-form, date-fns, Tailwind, shadcn/ui.

---

## 6. Arquitectura del Módulo

```text
apps/server/src/modules/events/
├── routes.ts                          # CRUD + attendee routes (mergeParams)
├── controller.ts                      # handlers con RBAC
├── service.ts                         # validación modalidad, CRUD, time helpers
├── dao.ts                             # Prisma ORM, filtros combinados, soft-delete
├── stateMachine.ts                    # transiciones RSVP válidas
├── types.ts                           # contratos de dominio
├── schemas/
│   ├── events.joi.ts                  # filters/create/update
│   └── event-rsvp.ts                  # schemas RSVP
└── attendee/
    ├── routes.ts / controller.ts / service.ts / dao.ts / types.ts
    └── rsvp-fixtures.ts

apps/client/src/modules/events/
├── api/eventsAPI.js                   # RTK Query (CRUD + RSVP)
├── pages/Events.jsx
├── components/                        # EventList, EventDialog, EventFiltersForm, AttendeeStatus, AttendeeList, AttendButton
├── utils/                             # schema.js (Zod), helpers.jsx, enums.js, index.js
└── constants.js
```

---

## 7. Building Blocks — Server

### Router (`routes.ts`)

`verifyToken` global. RBAC por `checkRoleAuthOrPermisssion` con roles ADMIN/MANAGER/USER y permisos `canCreate/View/Edit/DeleteEvents`. Validación Joi. Montaje de attendee routes con `mergeParams`.

| Método | Ruta           | Middleware                                               | Handler            |
| ------ | -------------- | -------------------------------------------------------- | ------------------ |
| GET    | `/`            | `canViewEvents` + `validateQueryParams`                  | `getAllEvents`     |
| POST   | `/`            | `canCreateEvents` + `validateSchema`                     | `createEvent`      |
| GET    | `/:id`         | `canViewEvents` + `validatePathParam`                    | `getById`          |
| PATCH  | `/:id`         | `canEditEvents` + `validatePathParam` + `validateSchema` | `updateById`       |
| DELETE | `/:id`         | `canDeleteEvents` + `validatePathParam`                  | `deleteById`       |
| POST   | `/:id/restore` | `canDeleteEvents` + `validatePathParam`                  | `restoreEventById` |
| GET    | `/export/ical` | `canViewEvents` + `EventsExportSchema`                   | `exportEventsIcal` |
| GET    | `/:id/ical`    | `canViewEvents` + `validatePathParam`                    | `exportEventIcal`  |

`GET /` propaga `req.userId` al service/dao para derivar `userStatus` (estado del usuario autenticado) por evento.

Attendee routes: `register`, `cancel`, `list`, `updateStatus` (admin).

### Service (`service.ts`)

- `timeStrToDate` / `formatTime`: columnas Time(0) ↔ epoch 1970 UTC.
- `validateEventModality`: limpia campo opuesto y valida requeridos por modalidad.
- `createEvent`, `getAllEvents` (expone `userStatus` y elimina el array `attendees` del payload), `updateEventById` (soporta restore con `deletedAt === null`; persiste `updatedBy` desde `req.userId`), `deleteEventById` (soft-delete), `restoreEventById` (flujo `POST /:id/restore`, persiste `updatedBy`), `getAllEventTypes`.
- PATCH parcial (6.1): `assertTimeRangeStillValid` cruza `startTime`/`endTime` enviados contra el valor persistido y lanza 400 si el rango resultante no cumple `start < end`.
- Capacidad en edición (6.2): `assertCapacityNotBelowAttendees` rechaza `capacity < attendeeCount` (400, RN-EVT-013); al subir la capacidad (o pasar a `0` = ilimitado) `promoteWaitlistToCapacity` promueve waitlist FIFO en una transacción hasta llenar cupo o agotar la lista.
- `businessTimeZone.ts`: `BUSINESS_TIMEZONE` (IANA, default UTC) → `getZonedParts`, `zonedDateTimeToUtc`, `buildEventStartInstant`.

### DAO (`dao.ts`)

- `getAllEvents`: filtros combinados (search, type, rango fechas, speaker, status upcoming/past, modality, showDeleted, paginación).
- `softDeleteEventById`, `restoreEventById`, `buildEventStatusFilter` (deriva upcoming/past con `BUSINESS_TIMEZONE`, default UTC).

### Attendee (`attendee/`)

- `register`: rechaza evento soft-deleted (`deletedAt != null` → 404, RN-RSVP-009), check evento pasado (`eventDate + startTime` interpretado en `BUSINESS_TIMEZONE`), idempotencia, capacidad, lock optimista, auditoría.
- `cancel`: transición, decremento y promoción FIFO. **Política de eventos pasados**: la cancelación self-service se rechaza con 400 si el inicio del evento ya pasó (`startInstant < now` en `BUSINESS_TIMEZONE`); los admins pueden seguir ajustando asistentes vía `PATCH .../attendees/:attendeeId`.
- `listAttendees`, `updateAttendeeStatus` (admin), `promoteFromWaitlist` (FIFO por `createdAt`).
- `dao.ts`: funciones transaction-aware; `findEventById` incluye `deletedAt`; `updateEventAttendeeCountWithLock` (optimistic lock).

### State Machine (`stateMachine.ts`)

Transiciones válidas: `null → {CONFIRMED,WAITLIST}`, `CONFIRMED → CANCELLED`, `WAITLIST → {CANCELLED,CONFIRMED}`, `CANCELLED → {CONFIRMED,WAITLIST}`.

---

## 8. Building Blocks — Client

### RTK Query (`eventsAPI.js`)

Endpoints: `getAllEvents` (envía todos los filtros vía `buildEventsQueryParams`), `getAllEventTypes`, `createEvent`, `updateEventById`, `deleteEventById`, `registerForEvent`, `cancelRegistration`, `listAttendees`, `updateAttendeeStatus`. Tag `'Events'`.

### Components

- `EventList`: tarjetas agrupadas por día (`toDateKey` normaliza `yyyy-MM-dd`), cupos (`capacity`/`attendeeCount`), badges `userStatus`, etiqueta de modalidad i18n con fallback al código (`getModalityLabel`), textos de estado/cupos/enlace (`confirmed`, `waitlist`, `unlimited_slots`, `slots_available`, `no_slots_available`, `join`, `no_events_available`) en EN/ES, `AttendButton` por evento (`onAttendStatusChange` refresca la lista).
- `Events` page: `buildEventsRequestArgs`, `useEventsQueryState`, `useEventsData` (expone `refetchEvents`), filtros completos y búsqueda.
- `EventDialog`: formulario Zod con validación condicional por modalidad.
- `EventFiltersForm`: filtros type, fechas, speaker, status, modalidad y `EMPTY_EVENT_FILTERS`.
- `AttendeeStatus`, `AttendeeList`, `AttendButton`: RSVP UI (`register`/`cancel_registration`/`leave_waitlist`, AlertDialog de resultado).
- `EventCalendar` / `EventCalendarWidget` (home): agrupan por `eventDate`, colores por `eventTypes.code` con fallback gris.

### Utils

- `schema.js` (Zod): `EventsSchema`, `EventsFiltersSchema`.
- `helpers.jsx`: colores, modalidad, `sortedEvents`, `filterFutureEvents`.
- `enums.js`, `index.js`, `constants.js` (`DEFAULT_PAGE_SIZE=20`, `MAX_PAGE_SIZE=100`).

---

## 9. Modelo de Datos

### `events`

| Columna             | Tipo            | Constraints                           |
| ------------------- | --------------- | ------------------------------------- |
| `id`                | `Int`           | PK autoincrement                      |
| `title`             | `String`        | `VarChar(100)`                        |
| `description`       | `String`        | `VarChar(200)`                        |
| `speaker`           | `String?`       | `VarChar(50)`                         |
| `startTime`         | `DateTime`      | Time(0)                               |
| `endTime`           | `DateTime`      | Time(0)                               |
| `eventDate`         | `DateTime`      | `Timestamp(3)`, index                 |
| `modality`          | `EventModality` | default `IN_PERSON`                   |
| `meetingUrl`        | `String?`       | `VarChar(500)`                        |
| `location`          | `String?`       | `VarChar(200)`                        |
| `createdBy`         | `Int`           | FK → users.id                         |
| `createdOn`         | `DateTime`      |                                       |
| `updatedOn`         | `DateTime?`     |                                       |
| `updatedBy`         | `Int?`          | FK → users.id (SetNull)               |
| `deletedAt`         | `DateTime?`     | soft-delete                           |
| `deletedBy`         | `Int?`          | FK → users.id                         |
| `eventTypeId`       | `Int`           | FK → eventTypes.id                    |
| `capacity`          | `Int`           | default 0 (0 = ilimitado)             |
| `attendeeCount`     | `Int`           | default 0                             |
| `remindersEnabled`  | `Boolean`       | default `true` (recordatorios 24h/1h) |
| `reminder24hSentAt` | `DateTime?`     | sello de envío recordatorio 24h       |
| `reminder1hSentAt`  | `DateTime?`     | sello de envío recordatorio 1h        |

Índices: `eventDate`, `modality`. Relaciones: `attendees[]`, `registration_log[]`.

### `eventTypes`

| Columna       | Tipo     | Constraints           |
| ------------- | -------- | --------------------- |
| `id`          | `Int`    | PK                    |
| `code`        | `String` | `VarChar(3)`, unique  |
| `description` | `String` | `VarChar(10)`, unique |

### `attendees`

| Columna     | Tipo             | Constraints               |
| ----------- | ---------------- | ------------------------- |
| `id`        | `Int`            | PK                        |
| `eventId`   | `Int`            | FK → events.id (Restrict) |
| `userId`    | `Int`            | FK → users.id             |
| `status`    | `AttendeeStatus` | default CONFIRMED         |
| `createdAt` | `DateTime`       | default now               |
| `updatedAt` | `DateTime?`      |                           |

Unique: `(eventId, userId)`. Índices: `(eventId, status)`, `userId`.

### `registration_log`

| Columna          | Tipo       | Constraints                  |
| ---------------- | ---------- | ---------------------------- |
| `id`             | `Int`      | PK                           |
| `attendeeId`     | `Int`      | FK → attendees.id (Restrict) |
| `eventId`        | `Int`      | FK → events.id               |
| `previousStatus` | `String?`  |                              |
| `newStatus`      | `String`   |                              |
| `changedBy`      | `Int?`     | FK → users.id (SetNull)      |
| `createdOn`      | `DateTime` | default now                  |

Índices: `(eventId, createdOn)`, `attendeeId`.

### Enums

- `EventModality`: `ONLINE`, `IN_PERSON`, `HYBRID`
- `AttendeeStatus`: `CONFIRMED`, `WAITLIST`, `CANCELLED`

---

## 10. Contratos de API

### GET /api/v1/events

Query: `searchQuery`, `type`, `dateFrom`, `dateTo`, `speaker`, `status`, `modality`, `showDeleted`, `page`, `limit`.
Response 200: `{ dataList: [...], total: N }`. Items incluyen `eventTypes: { code, description }`, `startTime`/`endTime` como `HH:mm` y `userStatus` (`CONFIRMED` | `WAITLIST` | `CANCELLED` | `null`) del usuario autenticado.

### POST /api/v1/events

Body: `{ title, description?, speaker?, startTime, endTime, eventDate, modality, meetingUrl?, location?, eventTypeId, capacity? }`.
`capacity`: `0` (default) = ilimitado; `>0` = máximo de asistentes CONFIRMED.
Response 201: event object.

### GET /api/v1/events/:id

Response 200: event object.

### PATCH /api/v1/events/:id

Body: parcial de create fields (min 1). Response 200: event object.

- 400 si `startTime >= endTime` (ambos en el body, o uno cruzado contra el valor persistido).
- 400 si `capacity` queda por debajo de `attendeeCount`.
- Al subir `capacity` (o `0` = ilimitado), promueve waitlist FIFO.
- `deletedAt: null` restaura (compatibilidad; preferir `POST /:id/restore`).

### DELETE /api/v1/events/:id

Soft-delete. Response 200: `{ message }`. 409 si ya eliminado (una sola respuesta).

### POST /api/v1/events/:id/restore

Requiere `canDeleteEvents`. Limpia `deletedAt`/`deletedBy` y setea `updatedBy`. 200 con el evento restaurado; 404 si no existe.

### iCal export

- `GET /api/v1/events/:id/ical` — descarga un evento como `.ics` (`text/calendar; charset=utf-8`, `attachment; filename="event-{id}.ics"`); 404 si no existe o está soft-deleted.
- `GET /api/v1/events/export/ical?startDate&endDate&eventType` — descarga eventos activos filtrados (`events.ics`); `endDate >= startDate`; cap 1000.
- Generado por `exportService.ts` con `ical-generator` + VTIMEZONE de `BUSINESS_TIMEZONE` (UTC emite `Z`); sin VALARM.

### Reminders (change `add-event-reminders`)

- Columnas `events.remindersEnabled/reminder24hSentAt/reminder1hSentAt` y `settings.remindersEnabled` (opt-out, default `true`).
- Scheduler BullMQ (`src/scheduler/`, cada 5 min, requiere `REDIS_URL`) emite `event:reminder` por `notificationBus` → SSE; flags se resetean al reprogramar (`eventDate`/`startTime`).

### RSVP

- POST `/api/v1/events/:id/attendees` — registrar (body: `{ userId }` o token).
- DELETE `/api/v1/events/:id/attendees/:userId` — cancelar.
- GET `/api/v1/events/:id/attendees` — listar (query: `status`).
- PATCH `/api/v1/events/:id/attendees/:userId` — cambiar status (admin).

---

## 11. Validación

### Joi (Server) — `schemas/events.joi.ts`

- `eventsFiltersSchema`: search, type, dateFrom, dateTo, speaker, status, modality, showDeleted, page, limit
- `eventsCreateSchema`: title (max100 req), description (max200), speaker (max50 opt), startTime/endTime (string req), eventDate (date req), modality (enum), meetingUrl/location (condicionales), eventTypeId (int req), capacity (int opt)
- `eventsUpdateSchema`: todos opcionales, `.min(1)`, validación cruzada modalidad y `startTime < endTime` cuando ambos están presentes (el caso parcial se valida en el service contra la fila persistida)

### Zod (Client) — `utils/schema.js`

- `EventsSchema`: title (max100 req), description (max200 opt), speaker (max50 opt), startTime/endTime (regex HH:mm), eventDate (date req), modality, meetingUrl/location (condicionales), eventTypeId (int positive req), capacity (int opt), `.refine(startTime < endTime)`
- `EventsFiltersSchema`: type, dateFrom, dateTo, speaker, status, modality, page, limit

---

## 12. Seguridad

- `verifyToken` global
- `checkRoleAuthOrPermisssion` con permisos: `canViewEvents`, `canCreateEvents`, `canEditEvents`, `canDeleteEvents`, `canRegisterForEvent`, `canCancelRegistration`, `canViewAttendees`, `canManageAttendees`
- Roles: ADMIN, MANAGER, USER
- ADMIN bypasses

---

## 13. Tests

- Server unit: `src/modules/events/*.unit.test.ts` (controller delete/update/restore, service update type/audit/soft-delete/combined-filters/restore/user-status/times/capacity, dao combined-filters/soft-delete/status-timezone/update-type/user-status, validation, helpers, businessTimeZone) + `attendee/*.unit.test.ts` (state machine, register/cancel/promote/admin/audit) — 25 archivos / 175 tests.
- Server integration: 7 archivos en `tests/integration/events/` — validación, soft-delete, filtros combinados + `events-rsvp-concurrency` (último asiento, `Promise.allSettled`), `events-rsvp` (mismo día, pasado, borrado, idempotencia, promoción waitlist, capacidad, admin lifecycle), `events-restore` (POST `/:id/restore`, PATCH `type`) y `events-rsvp-authorization` (401/403, USER solo sobre sí mismo) — 59 tests.
- Client: `EventList` (snapshot/behavior/attend/modality i18n), `EventFiltersForm` (snapshot/filters), `AttendeeStatus`, `AttendeeList`, `AttendButton`, `EventDialog`, `Events` (filters/attend/actions), `helpers.unit.test.js`, `eventsAPI.unit.test.js`, `schema.unit.test.js` + `contract/events.pact.test.js` — 16 archivos / 60 tests en el módulo.
- Cobertura (2026-12-28): server events 89.64% stmts / 87.01% branches / 86.95% funcs / 90.16% lines; client events 88.07% stmts / 74.18% branches / 76.85% funcs / 89.15% lines (stmts y lines ≥ 80%).

---

## 14. Riesgos y Deuda Técnica

| ID   | Descripción                                                                                                                   | Severidad    | Estado                                                                    |
| ---- | ----------------------------------------------------------------------------------------------------------------------------- | ------------ | ------------------------------------------------------------------------- |
| R-01 | `controller.ts:deleteEventById` — branch 409 no retorna, envía segunda respuesta 200                                          | **CRITICAL** | Resuelto (`events-model-hardening` §1)                                    |
| R-02 | `attendee/service.ts:register` — rechaza eventos del mismo día                                                                | **CRITICAL** | Resuelto (`events-model-hardening` §1)                                    |
| R-03 | `EventCalendar.jsx` — colores por defecto por mismatch `eventTypeDescription` vs payload real (`eventTypes.code/description`) | HIGH         | Resuelto (`events-model-hardening` §3)                                    |
| R-04 | `eventsAPI.js` — solo envía `search/page/limit`, backend soporta más filtros                                                  | MEDIUM       | Resuelto (`events-model-hardening` §4)                                    |
| R-05 | `speaker` requerido en cliente, opcional en backend (inconsistencia)                                                          | MEDIUM       | Resuelto (`events-model-hardening` §3)                                    |
| R-06 | `capacity = 0` = ilimitado no documentado en schema/API                                                                       | MEDIUM       | Resuelto (`events-model-hardening` §2)                                    |
| R-07 | `changedBy` en `registration_log` es `Int?` suelto (sin FK)                                                                   | MEDIUM       | Resuelto (`events-model-hardening` §2: FK + backfill)                     |
| R-08 | Etiquetas de modalidad hardcodeadas en español en `EventList.jsx`                                                             | LOW          | Resuelto (`events-model-hardening` §7: claves i18n)                       |
| R-09 | Cobertura 0% reportada en docs anteriores; tests existen pero no verificados                                                  | HIGH         | Resuelto: unit+integration verificados, cobertura events ≥80% stmts/lines |

---

## 15. Glosario

| Término               | Definición                                                 |
| --------------------- | ---------------------------------------------------------- |
| **eventTypes**        | Catálogo de tipos de evento (código 3 chars + descripción) |
| **startTime/endTime** | Hora de inicio/fin en formato HH:mm, guardado como Time(0) |
| **modality**          | ONLINE / IN_PERSON / HYBRID                                |
| **capacity**          | 0 = ilimitado; >0 = límite de asistentes                   |
| **attendeeCount**     | Contador de confirmados (lock optimista)                   |
| **registration_log**  | Auditoría de transiciones de status de asistentes          |

---

## 16. Apéndices

### Archivos clave

```text
SERVER: routes.ts, controller.ts, service.ts, dao.ts, stateMachine.ts, types.ts, schemas/events.joi.ts, schemas/event-rsvp.ts, attendee/*
CLIENT: api/eventsAPI.js, pages/Events.jsx, components/*, utils/*, constants.js
SCHEMA: apps/server/prisma/schema.prisma (events, eventTypes, attendees, registration_log)
TESTS: src/modules/events/*.unit.test.ts, attendee/*.unit.test.ts, tests/integration/events/*.integration.test.ts, client contract/events.pact.test.js
```

### Middleware Stack

`verifyToken` → `checkRoleAuthOrPermisssion` → `validateQueryParams/validateSchema/validatePathParam` → Controller → Service → DAO

### Changes OpenSpec relacionados

- `add-event-rsvp` (52/52 tasks; pendiente archivo/sync de specs) — RSVP base
- `add-event-reminders` (no iniciado, 0/38) — depende de RSVP + SSE
- `add-ical-export` (spec-only) — exportación iCal
- `add-sse-notification-infrastructure` (en progreso) — notificaciones
- `events-model-hardening` (implementación §1–§7, verificación §8–§9 pendiente) — correcciones y cierre de backlog; RTM en `docs/traceability/events-model-hardening.md`
