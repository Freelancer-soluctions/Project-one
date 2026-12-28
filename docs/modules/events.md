# Módulo: Events (Server + Client)

> Documentación técnica del módulo **Events**. arc42 / C4 / IEEE 1016.
> Backend: `apps/server/src/modules/events/`. Client: `apps/client/src/modules/events/`.
> Última actualización: 2026-12-27 (end-to-end review).

---

## 1. Metadatos

| Campo            | Valor                             |
| ---------------- | --------------------------------- |
| **Módulo**       | `events`                          |
| **Estado**       | Released (hardening en progreso: `events-model-hardening`) |
| **Path Server**  | `apps/server/src/modules/events/` |
| **Path Client**  | `apps/client/src/modules/events/` |
| **Base URL API** | `/api/v1/events`                  |
| **Prisma models**| `events`, `eventTypes`, `attendees`, `registration_log` |

---

## 2. Introducción y Objetivos

Gestión de eventos (calendario) con tipos, horarios, modalidad (presencial/online/híbrido), capacidad, registro de asistentes (RSVP) con lista de espera y auditoría. Soft-delete con restore.

Funcionalidades:

- CRUD de eventos con validación de modalidad (campos requeridos según modalidad)
- Filtros combinados: búsqueda, tipo, rango de fechas, speaker, status (upcoming/past), modalidad, soft-delete
- Paginación server-side
- RSVP: registro, cancelación, promoción FIFO desde waitlist, idempotencia, auditoría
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

**Out-of-Scope**: eventos recurrentes, notificaciones (change `add-event-reminders`), exportación iCal (change `add-ical-export`), SSE (change `add-sse-notification-infrastructure`).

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

| Método | Ruta   | Middleware                                              | Handler      |
| ------ | ------ | ------------------------------------------------------- | ------------ |
| GET    | `/`    | `canViewEvents` + `validateQueryParams`                  | `getAllEvents` |
| POST   | `/`    | `canCreateEvents` + `validateSchema`                     | `createEvent` |
| GET    | `/:id` | `canViewEvents` + `validatePathParam`                    | `getById`    |
| PATCH  | `/:id` | `canEditEvents` + `validatePathParam` + `validateSchema`  | `updateById` |
| DELETE | `/:id` | `canDeleteEvents` + `validatePathParam`                  | `deleteById` |

Attendee routes: `register`, `cancel`, `list`, `updateStatus` (admin).

### Service (`service.ts`)

- `timeStrToDate` / `formatTime`: columnas Time(0) ↔ epoch 1970 UTC.
- `validateEventModality`: limpia campo opuesto y valida requeridos por modalidad.
- `createEvent`, `getAllEvents`, `updateEventById` (soporta restore con `deletedAt === null`), `deleteEventById` (soft-delete), `getAllEventTypes`.

### DAO (`dao.ts`)

- `getAllEvents`: filtros combinados (search, type, rango fechas, speaker, status upcoming/past, modality, showDeleted, paginación).
- `softDeleteEventById`, `restoreEventById`, `buildEventStatusFilter` (deriva upcoming/past por hora UTC del servidor).

### Attendee (`attendee/`)

- `register`: check evento pasado, idempotencia, capacidad, lock optimista, auditoría.
- `cancel`: transición, decremento y promoción FIFO.
- `listAttendees`, `updateAttendeeStatus` (admin), `promoteFromWaitlist` (FIFO por `createdAt`).
- `dao.ts`: funciones transaction-aware; `updateEventAttendeeCountWithLock` (optimistic lock).

### State Machine (`stateMachine.ts`)

Transiciones válidas: `null → {CONFIRMED,WAITLIST}`, `CONFIRMED → CANCELLED`, `WAITLIST → {CANCELLED,CONFIRMED}`, `CANCELLED → {CONFIRMED,WAITLIST}`.

---

## 8. Building Blocks — Client

### RTK Query (`eventsAPI.js`)

Endpoints: `getAllEvents`, `getAllEventTypes`, `createEvent`, `updateEventById`, `deleteEventById`, `registerForEvent`, `cancelRegistration`, `listAttendees`, `updateAttendeeStatus`. Tag `'Events'`.

### Components

- `EventList`: tabla con title, type, fecha, horario, modalidad.
- `EventDialog`: formulario Zod con validación condicional por modalidad.
- `EventFiltersForm`: filtros type, fechas.
- `AttendeeStatus`, `AttendeeList`, `AttendButton`: RSVP UI.
- `EventCalendar` / `EventCalendarWidget` (home): agrupan por `eventDate`, colores por tipo.

### Utils

- `schema.js` (Zod): `EventsSchema`, `EventsFiltersSchema`.
- `helpers.jsx`: colores, modalidad, `sortedEvents`, `filterFutureEvents`.
- `enums.js`, `index.js`, `constants.js` (`DEFAULT_PAGE_SIZE=20`, `MAX_PAGE_SIZE=100`).

---

## 9. Modelo de Datos

### `events`

| Columna       | Tipo          | Constraints                       |
| ------------- | ------------- | --------------------------------- |
| `id`          | `Int`         | PK autoincrement                  |
| `title`       | `String`      | `VarChar(50)`                     |
| `description` | `String`      | `VarChar(200)`                    |
| `speaker`     | `String?`     | `VarChar(20)`                     |
| `startTime`   | `DateTime`    | Time(0)                           |
| `endTime`     | `DateTime`    | Time(0)                           |
| `eventDate`   | `DateTime`    | `Timestamp(3)`, index             |
| `modality`    | `EventModality` | default `IN_PERSON`             |
| `meetingUrl`  | `String?`     | `VarChar(500)`                    |
| `location`    | `String?`     | `VarChar(200)`                    |
| `createdBy`   | `Int`         | FK → users.id                     |
| `createdOn`   | `DateTime`    |                                   |
| `updatedOn`   | `DateTime?`   |                                   |
| `deletedAt`   | `DateTime?`   | soft-delete                       |
| `deletedBy`   | `Int?`        | FK → users.id                     |
| `eventTypeId` | `Int`         | FK → eventTypes.id                |
| `capacity`    | `Int`         | default 0 (0 = ilimitado)         |
| `attendeeCount`| `Int`        | default 0                         |

Índices: `eventDate`, `modality`. Relaciones: `attendees[]`, `registration_log[]`.

### `eventTypes`

| Columna       | Tipo     | Constraints   |
| ------------- | -------- | ------------- |
| `id`          | `Int`    | PK            |
| `code`        | `String` | `VarChar(3)`, unique |
| `description` | `String` | `VarChar(10)`, unique |

### `attendees`

| Columna     | Tipo            | Constraints                          |
| ----------- | --------------- | ------------------------------------ |
| `id`        | `Int`           | PK                                   |
| `eventId`   | `Int`           | FK → events.id (Restrict)            |
| `userId`    | `Int`           | FK → users.id                        |
| `status`    | `AttendeeStatus`| default CONFIRMED                    |
| `createdAt` | `DateTime`      | default now                          |
| `updatedAt` | `DateTime?`     |                                      |

Unique: `(eventId, userId)`. Índices: `(eventId, status)`, `(eventId, userId)`, `userId`.

### `registration_log`

| Columna         | Tipo       | Constraints                          |
| --------------- | ---------- | ------------------------------------ |
| `id`            | `Int`      | PK                                   |
| `attendeeId`    | `Int`      | FK → attendees.id (Cascade)          |
| `eventId`       | `Int`      | FK → events.id                       |
| `previousStatus`| `String?`  |                                      |
| `newStatus`     | `String`   |                                      |
| `changedBy`     | `Int?`     | (pendiente FK → users.id en hardening) |
| `createdOn`     | `DateTime` | default now                          |

Índices: `(eventId, createdOn)`, `attendeeId`.

### Enums

- `EventModality`: `ONLINE`, `IN_PERSON`, `HYBRID`
- `AttendeeStatus`: `CONFIRMED`, `WAITLIST`, `CANCELLED`

---

## 10. Contratos de API

### GET /api/v1/events

Query: `search`, `type`, `dateFrom`, `dateTo`, `speaker`, `status`, `modality`, `showDeleted`, `page`, `limit`.
Response 200: `{ dataList: [...], total: N }`. Items incluyen `eventTypes: { code, description }`.

### POST /api/v1/events

Body: `{ title, description?, speaker?, startTime, endTime, eventDate, modality, meetingUrl?, location?, eventTypeId, capacity? }`.
Response 201: event object.

### GET /api/v1/events/:id

Response 200: event object.

### PATCH /api/v1/events/:id

Body: parcial de create fields (min 1). Response 200: event object.

### DELETE /api/v1/events/:id

Response 200: `{ message }`. 409 si ya eliminado.

### RSVP

- POST `/api/v1/events/:id/attendees` — registrar (body: `{ userId }` o token).
- DELETE `/api/v1/events/:id/attendees/:userId` — cancelar.
- GET `/api/v1/events/:id/attendees` — listar (query: `status`).
- PATCH `/api/v1/events/:id/attendees/:userId` — cambiar status (admin).

---

## 11. Validación

### Joi (Server) — `schemas/events.joi.ts`

- `eventsFiltersSchema`: search, type, dateFrom, dateTo, speaker, status, modality, showDeleted, page, limit
- `eventsCreateSchema`: title (max50 req), description (max200), speaker (max20 opt), startTime/endTime (string req), eventDate (date req), modality (enum), meetingUrl/location (condicionales), eventTypeId (int req), capacity (int opt)
- `eventsUpdateSchema`: todos opcionales, `.min(1)`, validación cruzada modalidad

### Zod (Client) — `utils/schema.js`

- `EventsSchema`: title (max50 req), description (max200 opt), speaker (max20 opt), startTime/endTime (regex HH:mm), eventDate (date req), modality, meetingUrl/location (condicionales), eventTypeId (int positive req), capacity (int opt), `.refine(startTime < endTime)`
- `EventsFiltersSchema`: type, dateFrom, dateTo, speaker, status, modality, page, limit

---

## 12. Seguridad

- `verifyToken` global
- `checkRoleAuthOrPermisssion` con permisos: `canViewEvents`, `canCreateEvents`, `canEditEvents`, `canDeleteEvents`, `canRegisterForEvent`, `canCancelRegistration`, `canViewAttendees`, `canManageAttendees`
- Roles: ADMIN, MANAGER, USER
- ADMIN bypasses

---

## 13. Tests

- Server unit: 7 archivos en `src/modules/events/*.unit.test.ts` + 5 en `attendee/*.unit.test.ts` (state machine, register/cancel/promote/admin/audit).
- Server integration: 3 archivos en `tests/integration/events/` (validación, soft-delete, filtros combinados).
- Client: 4 archivos `.ui.test.jsx` (EventList, EventFiltersForm, AttendeeStatus, AttendeeList) + `contract/events.pact.test.js`.
- Cobertura: pendiente de verificación (umbral 80%).

---

## 14. Riesgos y Deuda Técnica

| ID   | Descripción                                                                                                                                      | Severidad |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------ | --------- |
| R-01 | `controller.ts:deleteEventById` — branch 409 no retorna, envía segunda respuesta 200 (bug crítico, en fix via `events-model-hardening`)            | **CRITICAL** |
| R-02 | `attendee/service.ts:register` — rechaza eventos del mismo día (bug crítico, en fix)                                                              | **CRITICAL** |
| R-03 | `EventCalendar.jsx` — colores por defecto por mismatch `eventTypeDescription` vs payload real (`eventTypes.code/description`)                     | HIGH      |
| R-04 | `eventsAPI.js` — solo envía `search/page/limit`, backend soporta más filtros                                                                     | MEDIUM    |
| R-05 | `speaker` requerido en cliente, opcional en backend (inconsistencia)                                                                              | MEDIUM    |
| R-06 | `capacity = 0` = ilimitado no documentado en schema/API                                                                                          | MEDIUM    |
| R-07 | `changedBy` en `registration_log` es `Int?` suelto (sin FK)                                                                                      | MEDIUM    |
| R-08 | Etiquetas de modalidad hardcodeadas en español en `EventList.jsx` (i18n pendiente)                                                                | LOW       |
| R-09 | Cobertura 0% reportada en docs anteriores; tests existen pero no verificados                                                                    | HIGH      |

---

## 15. Glosario

| Término               | Definición                                                 |
| --------------------- | ---------------------------------------------------------- |
| **eventTypes**        | Catálogo de tipos de evento (código 3 chars + descripción)  |
| **startTime/endTime** | Hora de inicio/fin en formato HH:mm, guardado como Time(0)  |
| **modality**          | ONLINE / IN_PERSON / HYBRID                                |
| **capacity**          | 0 = ilimitado; >0 = límite de asistentes                   |
| **attendeeCount**     | Contador de confirmados (lock optimista)                   |
| **registration_log**  | Auditoría de transiciones de status de asistentes           |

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

- `add-event-rsvp` (en progreso, 39/52) — RSVP base
- `add-event-reminders` (no iniciado, 0/38) — depende de RSVP + SSE
- `add-ical-export` (spec-only) — exportación iCal
- `add-sse-notification-infrastructure` (en progreso) — notificaciones
- `events-model-hardening` (planning complete) — correcciones y cierre de backlog
