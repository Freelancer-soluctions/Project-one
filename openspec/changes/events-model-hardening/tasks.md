# Tasks

## 1. Backend bugs críticos

- [ ] 1.1 Fix doble respuesta en delete: agregar `return` tras branch 409 en `apps/server/src/modules/events/controller.ts:deleteEventById` y verificar que el test de soft-delete pase
- [ ] 1.2 Fix comparación de fecha en register: reemplazar `new Date(event.eventDate) < new Date()` por comparación contra `eventDate + startTime` en `apps/server/src/modules/events/attendee/service.ts` y verificar test de register same-day

## 2. Schema y migración

- [ ] 2.1 Backfill `registration_log.changedBy` inválidos a NULL y agregar FK a `users.id` en `apps/server/prisma/schema.prisma`
- [ ] 2.2 Crear migración Prisma y regenerar client; verificar `prisma migrate dev` sin errores
- [ ] 2.3 Documentar `capacity = 0` como "ilimitado" en schema (comentario) y en docs de API

## 3. Frontend alineación

- [ ] 3.1 Alinear `getEventColor` en `apps/client/src/modules/home/components/EventCalendar.jsx` para usar `event.eventTypes?.code` con fallback gris
- [ ] 3.2 Ajustar call sites que usaban `eventTypeDescription` para usar `eventTypes.code/description`
- [ ] 3.3 Relajar Zod en `apps/client/src/modules/events/utils/schema.js` para `speaker` optional
- [ ] 3.4 Normalizar `eventDate` a `yyyy-MM-dd` en `EventList.jsx` para agrupación

## 4. Filtros completos en cliente

- [ ] 4.1 Ampliar `getAllEvents` en `apps/client/src/modules/events/api/eventsAPI.js` para enviar type, dateFrom, dateTo, speaker, status, modality
- [ ] 4.2 Agregar controles de filtro en `apps/client/src/modules/events/pages/Events.jsx` y verificar request incluye filtros

## 5. RSVP frontend integration

- [ ] 5.1 Integrar `AttendButton` en `EventList`/`Events` por evento (completar task 9.4 de add-event-rsvp)
- [ ] 5.2 Verificar registro/cancelación/waitlist desde la UI con tests RTL

## 6. i18n

- [ ] 6.1 Reemplazar etiquetas hardcodeadas de modalidad en `EventList.jsx` por claves i18n (EN/ES) con fallback

## 7. Tests de concurrencia e integración

- [ ] 7.1 Implementar test de concurrencia para último asiento con `Promise.allSettled` en `event-rsvp-register.unit.test.ts`
- [ ] 7.2 Completar tests de integración RSVP (tasks 11.1-11.3 de add-event-rsvp)
- [ ] 7.3 Verificar cobertura >= 80% en server y client para módulo events

## 8. Verificación final

- [x] 8.1 Ejecutar `openspec validate events-model-hardening`
- [ ] 8.2 Ejecutar tests unit + integration de server y client para events
- [ ] 8.3 Actualizar RTM en `docs/traceability/events-model-hardening.md`
