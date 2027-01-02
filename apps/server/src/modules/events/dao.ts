import { prisma } from '../../config/db.js';
import type { Prisma } from '@prisma/client';
import { getBusinessTimeZone, getZonedParts } from './businessTimeZone.js';
import type {
  CreateEventData,
  CreateEventForeignKeys,
  Event,
  EventDaoFilters,
  EventDaoResult,
  EventStatusBoundaries,
  EventType,
  SoftDeleteEventResult,
  UpdateEventData,
  UpdateEventForeignKeys,
} from './types.js';

/**
 * Creates a new event in the database.
 *
 * @param {Object} data - The data to insert into the database.
 * @param {string} data.title - The title of the event.
 * @param {string} data.description - The description of the event.
 * @param {string} data.speaker - The speaker of the event.
 * @param {Date} data.startTime - The start time of the event (Time(0) column).
 * @param {Date} data.endTime - The end time of the event (Time(0) column).
 * @param {string} data.eventDate - The event date.
 * @param {Date} data.createdOn - The creation timestamp.
 * @param {Object} foreignKeys - The foreign keys for the event.
 * @param {number} foreignKeys.createdBy - The ID of the user who created the event.
 * @param {number} foreignKeys.type - The ID of the event type.
 * @returns {Promise<Object>} The created event in the database.
 */
export const createEvent = async (
  data: CreateEventData,
  foreignKeys: CreateEventForeignKeys
): Promise<Event> => {
  const result = await prisma.events.create({
    data: {
      ...data,
      userEventCreated: {
        connect: {
          id: foreignKeys.createdBy,
        },
      },
      eventTypes: {
        connect: {
          id: foreignKeys.type,
        },
      },
    },
  });
  return Promise.resolve(result);
};

/**
 * Get a single event by its ID.
 *
 * @param {number} id - Event ID.
 * @returns {Promise<Object|null>} The event or null if not found.
 *
 * NOTA (migración TS): `events/service.js` ya llamaba a `eventDao.getEventById(rowId)`
 * (validación de modalidad en `updateEventById`) pero la función no existía en el dao:
 * el fallo era `TypeError: eventDao.getEventById is not a function` en tiempo de ejecución.
 */
export const getEventById = async (
  id: number,
  tx?: Prisma.TransactionClient
) => {
  const client = tx || prisma;
  return client.events.findUnique({
    where: { id },
  });
};

/**
 * Retrieves all available event types from the database.
 *
 * @returns {Promise<Array>} A list of event types from the database.
 */
export const getAllEventTypes = async (): Promise<EventType[]> => {
  const events = await prisma.eventTypes.findMany();
  return Promise.resolve(events);
};

/**
 * Retrieves all events from the database based on the provided filters with pagination.
 *
 * @param {Object} params - Query parameters.
 * @param {string} [params.searchQuery] - Search term to filter events.
 * @param {number} [params.take] - Number of items to take (limit).
 * @param {number} [params.skip] - Number of items to skip (offset).
 * @param {number} [params.page] - Current page number.
 * @param {number} [params.pageSize] - Number of items per page.
 * @param {boolean} [params.showDeleted=false] - Whether to include soft-deleted events.
 * @param {number} [params.type] - Filter by event type ID (exact match on eventTypeId).
 * @param {Date} [params.dateFrom] - Filter by start date (inclusive).
 * @param {Date} [params.dateTo] - Filter by end date (inclusive, normalized to end-of-day).
 * @param {string} [params.speaker] - Filter by speaker name (case-insensitive partial match).
 * @param {string} [params.status] - Filter by status: 'upcoming', 'past', or 'all'.
 * @param {string} [params.modality] - Filter by modality: 'ONLINE', 'IN_PERSON', or 'HYBRID'.
 * @returns {Promise<Object>} Paginated list of events with total count.
 */
/**
 * Traduce la paginación opcional del dao a argumentos de Prisma sin claves
 * `undefined` (que `exactOptionalPropertyTypes` rechaza).
 *
 * @param {number} [take] - Registros por página.
 * @param {number} [skip] - Registros a omitir.
 * @returns {Object} Argumentos de paginación listos para `findMany`.
 */
const toPaginationArgs = (take?: number, skip?: number) => ({
  ...(take !== undefined && { take }),
  ...(skip !== undefined && { skip }),
});

export const getAllEvents = async ({
  searchQuery,
  take,
  skip,
  page,
  pageSize,
  showDeleted = false,
  type,
  dateFrom,
  dateTo,
  speaker,
  status,
  modality,
  userId,
  // eslint-disable-next-line complexity -- getAllEvents filter builder has many optional branches
}: EventDaoFilters): Promise<EventDaoResult> => {
  const conditions: Prisma.eventsWhereInput[] = [];

  // Deleted filter (present unless showDeleted=true)
  if (!showDeleted) conditions.push({ deletedAt: null });

  // Search query filter (existing OR block on title/description/speaker)
  if (searchQuery) {
    const safeSearchQuery = String(searchQuery).replace(/\0/g, '');
    if (safeSearchQuery) {
      conditions.push({
        OR: [
          { title: { contains: safeSearchQuery, mode: 'insensitive' } },
          { description: { contains: safeSearchQuery, mode: 'insensitive' } },
          { speaker: { contains: safeSearchQuery, mode: 'insensitive' } },
        ],
      });
    }
  }

  // Type filter: exact match on eventTypeId
  if (type !== undefined) {
    conditions.push({ eventTypeId: type });
  }

  // Date range filter: inclusive range with dateTo normalized to end-of-day
  if (dateFrom !== undefined || dateTo !== undefined) {
    const dateFilter: { gte?: Date; lte?: Date } = {};
    if (dateFrom !== undefined) {
      dateFilter.gte = dateFrom;
    }
    if (dateTo !== undefined) {
      // Normalize dateTo to end-of-day (23:59:59.999) for inclusive range
      const dateToEndOfDay = new Date(
        dateTo.getTime() + 24 * 60 * 60 * 1000 - 1
      );
      dateFilter.lte = dateToEndOfDay;
    }
    conditions.push({ eventDate: dateFilter });
  }

  // Speaker filter: case-insensitive partial match (sanitize null bytes)
  if (speaker) {
    const safeSpeaker = String(speaker).replace(/\0/g, '');
    if (safeSpeaker) {
      conditions.push({
        speaker: { contains: safeSpeaker, mode: 'insensitive' },
      });
    }
  }

  // Status filter: derive upcoming/past from server UTC time
  if (status && status !== 'all') {
    conditions.push(buildEventStatusFilter(status));
  }

  // Modality filter: exact match on modality enum (skip invalid/null-byte values)
  if (modality && !String(modality).includes('\0')) {
    conditions.push({ modality });
  }

  const where = conditions.length > 0 ? { AND: conditions } : {};

  const [data, total] = await Promise.all([
    prisma.events.findMany({
      where,
      include: {
        eventTypes: true,
        userEventCreated: true,
        // Asistencia del usuario autenticado (userId 0 = sin coincidencia).
        attendees: {
          where: { userId: userId ?? 0 },
          select: { status: true },
          take: 1,
        },
      },
      orderBy: [{ eventDate: 'desc' }, { startTime: 'asc' }],
      ...toPaginationArgs(take, skip),
    }),
    prisma.events.count({ where }),
  ]);

  return { data, total, page, pageSize };
};

/**
 * Builds the day boundaries used to derive upcoming/past in the business timezone.
 * `eventDate` is a calendar date stored at UTC midnight, so the boundaries are
 * that calendar day's UTC midnight and end-of-day; `currentTimeOnEpoch` is the
 * current wall-clock time-of-day in the business timezone on the epoch date.
 *
 * @param {Date} now - Reference instant.
 * @param {string} timeZone - Business timezone (IANA).
 * @returns {{startOfTodayUTC: Date, endOfTodayUTC: Date, currentTimeOnEpoch: Date}} Boundary instants.
 */
const buildTodayBoundaries = (
  now: Date,
  timeZone: string
): EventStatusBoundaries => {
  const parts = getZonedParts(now, timeZone);
  const startOfTodayUTC = new Date(
    Date.UTC(parts.year, parts.month - 1, parts.day, 0, 0, 0, 0)
  );
  const endOfTodayUTC = new Date(
    Date.UTC(parts.year, parts.month - 1, parts.day, 23, 59, 59, 999)
  );
  const currentTimeOnEpoch = new Date(
    Date.UTC(1970, 0, 1, parts.hour, parts.minute, parts.second)
  );
  return { startOfTodayUTC, endOfTodayUTC, currentTimeOnEpoch };
};

/**
 * Builds the Prisma filter that derives upcoming/past events from the
 * business timezone (default UTC).
 * 'upcoming' keeps events later today (endTime not passed) or in future dates;
 * 'past' keeps events from earlier days or already finished today.
 *
 * @param {'upcoming'|'past'} status - Derived status requested by the caller.
 * @returns {Object} Prisma WHERE fragment for the requested status.
 */
const buildEventStatusFilter = (status: string): Prisma.eventsWhereInput => {
  const { startOfTodayUTC, endOfTodayUTC, currentTimeOnEpoch } =
    buildTodayBoundaries(new Date(), getBusinessTimeZone());

  if (status === 'upcoming') {
    return {
      OR: [
        { eventDate: { gt: endOfTodayUTC } },
        {
          AND: [
            { eventDate: { gte: startOfTodayUTC, lte: endOfTodayUTC } },
            { endTime: { gt: currentTimeOnEpoch } },
          ],
        },
      ],
    };
  }
  // 'past'
  return {
    OR: [
      { eventDate: { lt: startOfTodayUTC } },
      {
        AND: [
          { eventDate: { gte: startOfTodayUTC, lte: endOfTodayUTC } },
          { endTime: { lte: currentTimeOnEpoch } },
        ],
      },
    ],
  };
};

/**
 * Retrieves active events for iCal export with optional date-range and
 * event-type code filters (no pagination; capped by `take`).
 *
 * @param {Object} filters - Export filters.
 * @param {Date} [filters.startDate] - Lower bound (inclusive) on eventDate.
 * @param {Date} [filters.endDate] - Upper bound (inclusive) on eventDate.
 * @param {string} [filters.eventType] - Event type code (e.g. C01).
 * @param {number} [filters.take] - Row cap (default 1000).
 * @returns {Promise<Array>} Events ordered by date/time ascending.
 */
export const getEventsForExport = async ({
  startDate,
  endDate,
  eventType,
  take = 1000,
}: {
  startDate?: Date | undefined;
  endDate?: Date | undefined;
  eventType?: string | undefined;
  take?: number | undefined;
}): Promise<Event[]> => {
  const where: Prisma.eventsWhereInput = { deletedAt: null };
  if (startDate || endDate) {
    where.eventDate = {
      ...(startDate ? { gte: startDate } : {}),
      ...(endDate ? { lte: endDate } : {}),
    };
  }
  if (eventType) {
    where.eventTypes = { code: eventType };
  }
  return prisma.events.findMany({
    where,
    orderBy: [{ eventDate: 'asc' }, { startTime: 'asc' }],
    take,
  });
};

/**
 * Updates an existing event in the database based on the provided filter and data.
 *
 * @param {Object} data - The fields to update in the event.
 * @param {string} [data.title] - The title of the event.
 * @param {string} [data.description] - The description of the event.
 * @param {string} [data.speaker] - The speaker of the event.
 * @param {Date} [data.startTime] - The start time of the event (Time(0) column).
 * @param {Date} [data.endTime] - The end time of the event (Time(0) column).
 * @param {string} [data.eventDate] - The event date.
 * @param {Date} [data.updatedOn] - The timestamp of the last update.
 * @param {number} [data.updatedBy] - User ID of the update actor (connected as `userEventUpdated`).
 * @param {Object} foreignKeys - The foreign keys for the event.
 * @param {number} foreignKeys.type - The ID of the event type.
 * @param {Object} where - The conditions to identify the event to update.
 * @returns {Promise<Object>} The updated event in the database.
 */
export const updateEventById = async (
  data: UpdateEventData,
  foreignKeys: UpdateEventForeignKeys,
  where: Prisma.eventsWhereUniqueInput,
  tx?: Prisma.TransactionClient
): Promise<Event> => {
  const client = tx || prisma;
  const { updatedBy, ...eventData } = data;
  const result = await client.events.update({
    where,
    data: {
      ...eventData,
      ...(foreignKeys.type !== undefined && {
        eventTypes: {
          connect: {
            id: foreignKeys.type,
          },
        },
      }),
      ...(updatedBy !== undefined && {
        userEventUpdated: {
          connect: { id: updatedBy },
        },
      }),
    },
  });
  return Promise.resolve(result);
};

/**
 * Soft deletes an event by setting deletedAt and deletedBy fields.
 *
 * @param {number} id - The ID of the event to soft delete.
 * @param {number} userId - The ID of the user performing the deletion.
 * @returns {Promise<Object>} Result object with status and event data.
 * @throws {Error} If database operation fails.
 */
export const softDeleteEventById = async (
  id: number,
  userId: number
): Promise<SoftDeleteEventResult> => {
  const updated = await prisma.events.updateMany({
    where: { id, deletedAt: null },
    data: {
      deletedAt: new Date(),
      deletedBy: userId,
      updatedOn: new Date(),
      updatedBy: userId,
    },
  });

  if (updated.count === 0) {
    const existing = await prisma.events.findUnique({ where: { id } });
    if (!existing) {
      return { status: 'not-found' };
    }
    return { status: 'already-deleted' };
  }

  const updatedEvent = await prisma.events.findUnique({ where: { id } });
  if (!updatedEvent) {
    return { status: 'not-found' };
  }

  return { status: 'deleted', event: updatedEvent };
};

/**
 * Returns distinct user ids with active attendance (CONFIRMED or WAITLIST)
 * for an event — used to notify attendees when the event is cancelled
 * (soft-deleted, task 5.4).
 *
 * @param {number} eventId - Event ID.
 * @returns {Promise<number[]>} Distinct attendee user ids.
 */
export const getAttendeeUserIdsForEvent = async (
  eventId: number
): Promise<number[]> => {
  const attendees = await prisma.attendees.findMany({
    where: { eventId, status: { in: ['CONFIRMED', 'WAITLIST'] } },
    select: { userId: true },
    distinct: ['userId'],
  });
  return attendees.map((attendee) => attendee.userId);
};

/**
 * Restores a soft-deleted event by clearing deletedAt and deletedBy fields.
 *
 * @param {number} id - The ID of the event to restore.
 * @param {number} [userId] - Authenticated user performing the restore (`updatedBy`).
 * @returns {Promise<Object|null>} The restored event or null if not found.
 * @throws {Error} If database operation fails.
 */
export const restoreEventById = async (
  id: number,
  userId?: number
): Promise<Event | null> => {
  const event = await prisma.events.findUnique({ where: { id } });

  // Only restore events that are actually soft-deleted.
  if (!event || event.deletedAt === null) {
    return null;
  }

  const restoredEvent = await prisma.events.update({
    where: { id },
    data: {
      deletedAt: null,
      deletedBy: null,
      updatedOn: new Date(),
      ...(userId !== undefined ? { updatedBy: userId } : {}),
    },
  });

  return Promise.resolve(restoredEvent);
};
