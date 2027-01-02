import * as eventDao from './dao.js';
import { lockEventForUpdate, promoteFromWaitlist } from './attendee/service.js';
import * as attendeeDao from './attendee/dao.js';
import bus, { BUS_EVENTS } from '../../common/notificationBus.js';
import { prisma } from '../../config/db.js';
import type { Prisma } from '@prisma/client';
import ClientError from '../../utils/responses&Errors/errors.js';
import { getSafePagination } from '../../utils/pagination/pagination.js';
import type {
  CreateEventInput,
  CreateEventResult,
  DeleteEventResult,
  Event,
  EventFilters,
  EventResponse,
  EventServiceResult,
  EventType,
  UpdateEventData,
  UpdateEventForeignKeys,
  UpdateEventInput,
  UpdateEventPayload,
} from './types.js';

/**
 * Converts a time string in "HH:mm" format to a Date object on the fixed epoch date (1970-01-01).
 * Used for Prisma input when writing to Time(0) columns.
 *
 * @param {string} timeStr - Time string in "HH:mm" format (e.g., "14:30")
 * @returns {Date} Date object with the time set on 1970-01-01
 */
export const timeStrToDate = (timeStr: string): Date => {
  if (!timeStr || typeof timeStr !== 'string') {
    throw new Error(
      `timeStrToDate: expected a valid HH:mm string, got ${typeof timeStr}`
    );
  }
  const [hours, minutes] = timeStr.split(':').map(Number);
  if (isNaN(Number(hours)) || isNaN(Number(minutes))) {
    throw new Error(`timeStrToDate: invalid time string "${timeStr}"`);
  }
  // Use UTC to avoid local timezone offset shifting the time
  return new Date(Date.UTC(1970, 0, 1, hours, minutes));
};

/**
 * Extracts "HH:mm" string from a Date object.
 * Used for API response serialization when reading from Time(0) columns.
 *
 * @param {Date} date - Date object (typically from Prisma Time(0) column)
 * @returns {string|null} Time string in "HH:mm" format (e.g., "09:05") or null if date is falsy
 */
export const formatTime = (date: Date | null | undefined): string | null => {
  if (!date) return null;
  const hours = date.getUTCHours();
  const minutes = date.getUTCMinutes();
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
};

/**
 * Validates modality-specific field requirements and clears opposing fields.
 * - ONLINE: meetingUrl required, location cleared
 * - IN_PERSON: location required, meetingUrl cleared
 * - HYBRID: both meetingUrl and location required
 *
 * @param {Object} data - Event data containing modality, meetingUrl, location
 * @param {Object} [currentEvent] - Current event from DB (for update validation)
 * @returns {Object} data with opposing fields cleared based on modality
 * @throws {Error} If validation fails
 */

// Reglas por modalidad: campo a limpiar + campos requeridos + mensaje exacto
// (los mensajes se preservan igual que en la versión con if/else encadenado).
const MODALITY_RULES: Record<
  string,
  { clearField: string | null; requiredFields: string[]; errorMessage: string }
> = {
  ONLINE: {
    clearField: 'location',
    requiredFields: ['meetingUrl'],
    errorMessage: 'meetingUrl is required for ONLINE events',
  },
  IN_PERSON: {
    clearField: 'meetingUrl',
    requiredFields: ['location'],
    errorMessage: 'location is required for IN_PERSON events',
  },
  HYBRID: {
    clearField: null,
    requiredFields: ['meetingUrl', 'location'],
    errorMessage: 'both meetingUrl and location are required for HYBRID events',
  },
};

export const validateEventModality = (
  data: CreateEventInput | UpdateEventInput,
  currentEvent: Event | null = null
): CreateEventInput | UpdateEventInput => {
  const effectiveModality = data.modality || currentEvent?.modality;

  // Skip if no modality at all
  if (!effectiveModality) {
    return data;
  }

  // Create mutable copy to clear opposing fields
  const validatedData = { ...data };

  const rule = MODALITY_RULES[effectiveModality];

  // Modalidad desconocida: se devuelve la copia sin cambios (comportamiento
  // idéntico a la cadena de if/else original, que no tenía rama por defecto).
  if (!rule) {
    return validatedData;
  }

  // Use currentEvent fields as fallback when modality in payload but
  // meetingUrl/location missing
  const effectiveFields = {
    meetingUrl: data.meetingUrl ?? currentEvent?.meetingUrl,
    location: data.location ?? currentEvent?.location,
  };

  // Modality-specific field clearing AND required-field validation
  if (rule.clearField) {
    (validatedData as Record<string, unknown>)[rule.clearField] = null;
  }
  const effectiveRecord = effectiveFields as Record<string, unknown>;
  if (rule.requiredFields.some((field) => !effectiveRecord[field])) {
    throw new ClientError(rule.errorMessage, 400);
  }

  return validatedData;
};

/**
 * Creates a new event item in the database.
 *
 * @param {Object} data - The data for the new event item.
 * @param {string} data.title - The title of the event item.
 * @param {string} data.description - The description of the event item.
 * @param {string} data.speaker - The speaker of the event item.
 * @param {string} data.startTime - The startTime of the event item (HH:mm format).
 * @param {string} data.endTime - The endTime of the event item (HH:mm format).
 * @param {string} data.eventDate - The eventDate of the event item.
 * @param {string} data.type - The type of the event item.
 * @param {number} userId - The ID of the user creating the event.
 * @returns {Promise<Object>} The created event item.
 */
export const createEvent = async (
  data: CreateEventInput,
  userId: number
): Promise<CreateEventResult> => {
  // Validate modality-specific requirements before creating (the validated copy
  // clears the opposing field; the raw payload must not be persisted).
  const validatedData = validateEventModality(data) as CreateEventInput;
  const { type, startTime, endTime, ...dataToSave } = validatedData;
  const createData = {
    ...dataToSave,
    startTime: timeStrToDate(startTime),
    endTime: timeStrToDate(endTime),
    createdOn: new Date(),
  };
  const foreignKeys = {
    type: Number(type),
    createdBy: Number(userId),
  };
  const createdEvent = await eventDao.createEvent(createData, foreignKeys);
  // Format response times back to HH:mm for API consumers
  return {
    ...createdEvent,
    startTime: formatTime(createdEvent.startTime),
    endTime: formatTime(createdEvent.endTime),
  };
};

/**
 * Retrieves all available event types from the database.
 *
 * @returns {Promise<Array>} A list of all event types.
 */
export const getAllEventTypes = async (): Promise<EventType[]> => {
  const data = await eventDao.getAllEventTypes();
  return data;
};

/**
 * Retrieves all events from the database with optional filters and pagination.
 *
 * @param {Object} params - The parameters for fetching events.
 * @param {string} [params.searchQuery] - Filter by search term (title, description, speaker).
 * @param {number} [params.page] - Page number for pagination.
 * @param {number} [params.limit] - Number of items per page.
 * @param {boolean} [params.showDeleted=false] - Whether to include soft-deleted events.
 * @param {number} [params.type] - Filter by event type ID (exact match on eventTypeId).
 * @param {Date|string} [params.dateFrom] - Filter by start date (inclusive, ISO date string).
 * @param {Date|string} [params.dateTo] - Filter by end date (inclusive, ISO date string, normalized to end-of-day).
 * @param {string} [params.speaker] - Filter by speaker name (case-insensitive partial match).
 * @param {string} [params.status] - Filter by status: 'upcoming', 'past', or 'all'.
 * @param {string} [params.modality] - Filter by modality: 'ONLINE', 'IN_PERSON', or 'HYBRID'.
 * @returns {Promise<Object>} A paginated list of events matching the filters.
 */
export const getAllEvents = async (
  {
    searchQuery,
    page,
    limit,
    showDeleted = false,
    type,
    dateFrom,
    dateTo,
    speaker,
    status,
    modality,
  }: EventFilters,
  userId?: number
): Promise<EventServiceResult> => {
  const { take, skip } = getSafePagination({ page, limit });
  const result = await eventDao.getAllEvents({
    searchQuery,
    take,
    skip,
    page,
    pageSize: limit,
    showDeleted,
    type,
    dateFrom: dateFrom ? new Date(dateFrom) : undefined,
    dateTo: dateTo ? new Date(dateTo) : undefined,
    speaker,
    status,
    modality,
    userId,
  });
  // Format startTime/endTime from Date to HH:mm for all events in response.
  // (El response cambia la forma respecto a las columnas Time/Date del schema, así que se
  // construye un objeto nuevo en lugar de reasignar `result.data`.)
  if (result.data && Array.isArray(result.data)) {
    return {
      ...result,
      data: result.data.map(({ attendees, ...event }) => ({
        ...event,
        startTime: formatTime(event.startTime),
        endTime: formatTime(event.endTime),
        userStatus: attendees?.[0]?.status ?? null,
      })),
    };
  }
  return result;
};

/**
 * Validates a partial PATCH of `startTime`/`endTime` against the persisted value
 * of the missing side (task 6.1). Both values are "HH:mm" strings, so the
 * lexicographic comparison is equivalent to chronological order.
 *
 * @param {Object} currentEvent - Persisted event row.
 * @param {string} [startTime] - New start time (HH:mm) when provided.
 * @param {string} [endTime] - New end time (HH:mm) when provided.
 * @throws {ClientError} 400 when the resulting range is not start < end.
 */
const assertTimeRangeStillValid = (
  currentEvent: Event,
  startTime?: string,
  endTime?: string
): void => {
  const effectiveStart = startTime ?? formatTime(currentEvent.startTime);
  const effectiveEnd = endTime ?? formatTime(currentEvent.endTime);
  if (
    effectiveStart !== null &&
    effectiveEnd !== null &&
    effectiveStart >= effectiveEnd
  ) {
    throw new ClientError('startTime must be earlier than endTime', 400);
  }
};

/**
 * Rejects a capacity edit that would drop below the number of confirmed
 * attendees (task 6.2, RN-EVT-013). Capacity 0 means unlimited and is always
 * allowed.
 *
 * @param {number} capacity - New capacity (0 = unlimited).
 * @param {Object} currentEvent - Persisted event row with `attendeeCount`.
 * @throws {ClientError} 400 when capacity < attendeeCount.
 */
const assertCapacityNotBelowAttendees = (
  capacity: number,
  currentEvent: Event
): void => {
  if (capacity > 0 && capacity < currentEvent.attendeeCount) {
    throw new ClientError(
      'capacity cannot be lower than current attendeeCount',
      400
    );
  }
};

/**
 * Whether a capacity change frees seats for waitlisted attendees: raising a
 * limited capacity, or switching to unlimited (0).
 *
 * @param {number} previousCapacity - Capacity persisted before the update.
 * @param {number} newCapacity - Capacity requested in the PATCH.
 * @returns {boolean} true when a FIFO promotion pass is required.
 */
const shouldPromoteForCapacity = (
  previousCapacity: number,
  newCapacity: number
): boolean =>
  newCapacity === 0 ? previousCapacity !== 0 : newCapacity > previousCapacity;

/**
 * Promotes waitlisted attendees FIFO until the new capacity is filled or the
 * waitlist is exhausted (task 6.2, design D10). Runs in a single transaction.
 *
 * @param {number} eventId - Event ID.
 * @param {number} capacity - New capacity (0 = unlimited → promote all).
 * @param {number} confirmedCount - Confirmed attendees counted before promotion.
 */
const promoteWaitlistToCapacity = async (
  eventId: number,
  capacity: number,
  tx?: Prisma.TransactionClient
): Promise<number[]> => {
  const run = async (transactionClient: Prisma.TransactionClient) => {
    await lockEventForUpdate(eventId, transactionClient);
    // Seed from the live count inside the locked transaction (not the stale
    // scalar) so concurrent capacity edits cannot over/under-promote.
    const confirmedCount = await attendeeDao.countConfirmedAttendees(
      eventId,
      transactionClient
    );
    const userIds: number[] = [];
    let confirmed = confirmedCount;
    while (capacity === 0 || confirmed < capacity) {
      const promoted = await promoteFromWaitlist(eventId, transactionClient);
      if (!promoted) break;
      userIds.push(promoted.userId);
      confirmed += 1;
    }
    return userIds;
  };

  if (tx) {
    // Caller owns the transaction (and post-commit notification emission).
    return run(tx);
  }

  const promotedUsers = await prisma.$transaction(run);
  const event = await eventDao.getEventById(eventId);
  // Notify after commit so a rolled-back promotion never notifies users.
  for (const userId of promotedUsers) {
    bus.emit(BUS_EVENTS.WAITLIST_PROMOTED, {
      userId,
      eventId,
      eventTitle: event?.title ?? '',
      timestamp: new Date().toISOString(),
    });
  }
  return promotedUsers;
};

/**
 * Whether the PATCH touches modality-related fields (needs modality rules and
 * a lookup of the persisted event).
 *
 * @param {Object} data - Validated update payload.
 * @returns {boolean} true when any modality field is present.
 */
const hasModalityFields = (data: UpdateEventInput): boolean =>
  data.modality !== undefined ||
  data.meetingUrl !== undefined ||
  data.location !== undefined;

/**
 * Runs the validations that need the persisted event row: modality rules,
 * partial time cross-validation (6.1) and capacity floor (6.2).
 *
 * @param {Object} currentEvent - Persisted event row.
 * @param {Object} data - Validated update payload.
 * @param {string} [startTime] - New start time (HH:mm) when provided.
 * @param {string} [endTime] - New end time (HH:mm) when provided.
 * @param {boolean} isRestoreRequest - true when the PATCH restores a soft-deleted event.
 * @returns {Object|null} Modality-validated payload when modality changed, else null.
 */
const applyCurrentEventValidations = (
  currentEvent: Event,
  data: UpdateEventInput,
  startTime: string | undefined,
  endTime: string | undefined,
  isRestoreRequest: boolean
): CreateEventInput | UpdateEventInput | null => {
  const validated = hasModalityFields(data)
    ? validateEventModality(data, currentEvent)
    : null;
  if (startTime !== undefined || endTime !== undefined) {
    assertTimeRangeStillValid(currentEvent, startTime, endTime);
  }
  if (data.capacity !== undefined && !isRestoreRequest) {
    assertCapacityNotBelowAttendees(data.capacity, currentEvent);
  }
  return validated;
};

/**
 * Resets reminder sent flags when the event is rescheduled (eventDate or
 * startTime changed) so 24h/1h reminders fire again relative to the new start.
 *
 * @param {Object} data - PATCH payload.
 * @param {string} [startTime] - New start time (HH:mm) when provided.
 * @param {Object} dataToSave - Mutable payload to extend with null flags.
 */
const resetRemindersIfRescheduled = (
  data: UpdateEventInput,
  startTime: string | undefined,
  currentEvent: Event | null,
  dataToSave: UpdateEventPayload
): void => {
  if (!currentEvent) return;
  let changed = false;
  if (
    startTime !== undefined &&
    formatTime(currentEvent.startTime) !== startTime
  ) {
    changed = true;
  }
  if (data.eventDate !== undefined) {
    const newDate = new Date(data.eventDate as string | Date);
    if (
      !Number.isNaN(newDate.getTime()) &&
      new Date(currentEvent.eventDate).getTime() !== newDate.getTime()
    ) {
      changed = true;
    }
  }
  if (changed) {
    dataToSave.reminder24hSentAt = null;
    dataToSave.reminder1hSentAt = null;
  }
};

/**
 * Serializes an event row with `startTime`/`endTime` as "HH:mm".
 *
 * @param {Object} event - Event row with Date times.
 * @returns {Object} Event response with formatted times.
 */
const formatEventResponse = (event: Event): EventResponse => ({
  ...event,
  startTime: formatTime(event.startTime),
  endTime: formatTime(event.endTime),
});

/**
 * Normalizes the PATCH payload to persistence shape: converts provided times
 * to Time(0) Dates and stamps `updatedOn`/`updatedBy`.
 *
 * @param {Object} params - Payload inputs.
 * @param {Object} params.dataToSave - Mutable payload holding the remaining fields.
 * @param {string} [params.startTime] - New start time (HH:mm).
 * @param {string} [params.endTime] - New end time (HH:mm).
 * @param {number} [params.userId] - Authenticated user (`updatedBy`).
 * @returns {Object} Ready-to-persist update data.
 */
const buildUpdateData = ({
  dataToSave,
  startTime,
  endTime,
  userId,
}: {
  dataToSave: UpdateEventPayload;
  startTime: string | undefined;
  endTime: string | undefined;
  userId: number | undefined;
}): UpdateEventData => {
  if (startTime !== undefined) {
    dataToSave.startTime = timeStrToDate(startTime);
  }
  if (endTime !== undefined) {
    dataToSave.endTime = timeStrToDate(endTime);
  }
  dataToSave.updatedOn = new Date();
  if (userId !== undefined) {
    dataToSave.updatedBy = userId;
  }
  // En este punto las horas ya son `Date` (timeStrToDate): el cast único documenta
  // esa garantía frente al payload de persistencia del dao.
  return dataToSave as UpdateEventData;
};

/**
 * Restore branch of PATCH (`deletedAt: null`): restores the event and, when
 * other fields came in the same body, applies them afterwards.
 *
 * @param {number} rowId - Event ID.
 * @param {Object} dataToSave - Normalized payload (length > 1 means extra fields).
 * @param {Object} updateData - Payload cast for persistence.
 * @param {Object} foreignKeys - FK changes (type).
 * @returns {Promise<Object|null>} Restored event response or null if not found.
 */
const restoreEventOnPatch = async (
  rowId: number,
  dataToSave: UpdateEventPayload,
  updateData: UpdateEventData,
  foreignKeys: UpdateEventForeignKeys,
  userId?: number
): Promise<EventResponse | null> => {
  const restoredEvent = await eventDao.restoreEventById(rowId, userId);
  if (!restoredEvent) return null;
  const hasExtraFields = Object.keys(dataToSave).some(
    (key) => key !== 'updatedOn' && key !== 'updatedBy'
  );
  if (!hasExtraFields) {
    return formatEventResponse(restoredEvent);
  }
  const updatedEvent = await eventDao.updateEventById(updateData, foreignKeys, {
    id: rowId,
  });
  return formatEventResponse(updatedEvent);
};

/**
 * Promotes the waitlist AFTER a capacity edit when the change frees seats.
 *
 * @param {number} rowId - Event ID.
 * @param {Object} data - Original PATCH payload.
 * @param {Object|null} currentEvent - Persisted row before the update.
 * @param {boolean} hasCapacityUpdate - Whether the PATCH carried `capacity`.
 */
/**
 * Updates an existing event item in the database by its ID.
 * Handles restore operation when deletedAt is explicitly set to null in the request body.
 *
 * @param {number} eventId - The ID of the event item to update.
 * @param {Object} data - The updated data for the event item.
 * @param {string} [data.title] - The title of the event item.
 * @param {string} [data.description] - The description of the event item.
 * @param {string} [data.speaker] - The speaker of the event item.
 * @param {string} [data.startTime] - The startTime of the event item (HH:mm format).
 * @param {string} [data.endTime] - The endTime of the event item (HH:mm format).
 * @param {string} [data.eventDate] - The eventDate of the event item.
 * @param {string} [data.type] - The type of the event item.
 * @param {Date|null} [data.deletedAt] - Set to null to restore a soft-deleted event.
 * @param {number|null} [data.deletedBy] - User ID who deleted (cleared on restore).
 * @param {number} [userId] - Authenticated user ID, persisted as `updatedBy`.
 * @returns {Promise<Object|null>} The updated/restored event item, or null if not found.
 */
// eslint-disable-next-line max-lines-per-function -- capacity update is a single transactional unit
export const updateEventById = async (
  eventId: number | string,
  data: UpdateEventInput,
  userId?: number
  // eslint-disable-next-line complexity -- updateEventById validation/promotion flow
): Promise<EventResponse | null> => {
  const rowId = Number(eventId);
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- destructuring omits non-persisted fields
  const { type, startTime, endTime, deletedAt, _deletedBy, ...restData } = data;
  // El payload vuelve a aceptar `startTime`/`endTime` (ya como `Date`) tras la
  // normalización de abajo, igual que en el objeto original sin tipos.
  const dataToSave: UpdateEventPayload = { ...restData };
  const isRestoreRequest = deletedAt === null;
  const hasTimeUpdate = startTime !== undefined || endTime !== undefined;
  const hasCapacityUpdate = data.capacity !== undefined;
  // Fetch current event when a field needs validation/derivation against the
  // persisted row: modality rules, partial time cross-validation (6.1) and
  // capacity checks/promotions (6.2), plus reminder reset comparison.
  let currentEvent: Event | null = null;
  if (
    hasModalityFields(data) ||
    hasTimeUpdate ||
    hasCapacityUpdate ||
    data.eventDate !== undefined
  ) {
    currentEvent = await eventDao.getEventById(rowId);
    if (!currentEvent) {
      return null; // Event not found
    }
    resetRemindersIfRescheduled(data, startTime, currentEvent, dataToSave);
    const validated = applyCurrentEventValidations(
      currentEvent,
      data,
      startTime,
      endTime,
      isRestoreRequest
    );
    if (validated) {
      // Only modality-related fields may change here. Assigning the whole
      // validated payload would re-inject `type`/`startTime`/`endTime`/
      // `deletedAt` into the Prisma update data (PrismaClientValidationError).
      const validatedRecord = validated as Record<string, unknown>;
      for (const key of ['modality', 'meetingUrl', 'location'] as const) {
        if (key in validatedRecord) {
          (dataToSave as Record<string, unknown>)[key] = validatedRecord[key];
        }
      }
    }
  }

  const updateData = buildUpdateData({
    dataToSave,
    startTime,
    endTime,
    userId,
  });
  const foreignKeys: UpdateEventForeignKeys =
    type !== undefined ? { type: Number(type) } : {};

  if (isRestoreRequest) {
    return restoreEventOnPatch(
      rowId,
      dataToSave,
      updateData,
      foreignKeys,
      userId
    );
  }

  // Capacity changes must be serialized with concurrent registrations/capacity
  // edits: lock the event row, re-read the persisted count, re-validate the
  // floor and promote from the fresh count (design §Decision 5 / tasks 6.7).
  if (hasCapacityUpdate && !isRestoreRequest) {
    const newCapacity = data.capacity ?? 0;

    const result = await prisma.$transaction(async (tx) => {
      await lockEventForUpdate(rowId, tx);
      const fresh = await eventDao.getEventById(rowId, tx);
      if (!fresh) return null;
      assertCapacityNotBelowAttendees(newCapacity, fresh);
      const shouldPromote = shouldPromoteForCapacity(
        fresh.capacity,
        newCapacity
      );
      const updated = await eventDao.updateEventById(
        updateData,
        foreignKeys,
        { id: rowId },
        tx
      );
      let promotedUsers: number[] = [];
      if (shouldPromote) {
        promotedUsers = await promoteWaitlistToCapacity(rowId, newCapacity, tx);
      }
      return { updated, promotedUsers, title: fresh.title };
    });

    if (!result) return null;
    for (const userId of result.promotedUsers) {
      bus.emit(BUS_EVENTS.WAITLIST_PROMOTED, {
        userId,
        eventId: rowId,
        eventTitle: result.title,
        timestamp: new Date().toISOString(),
      });
    }
    return formatEventResponse(result.updated);
  }

  // Normal update (no restore)
  const updatedEvent = await eventDao.updateEventById(updateData, foreignKeys, {
    id: rowId,
  });
  return formatEventResponse(updatedEvent);
};

/**
 * Soft deletes an event item from the database by its ID.
 *
 * @param {number} id - The ID of the event item to delete.
 * @param {number} userId - The ID of the user performing the deletion.
 * @returns {Promise<Object>} The result with status code and event data or error message.
 */
export const deleteEventById = async (
  id: number | string,
  userId: number
): Promise<DeleteEventResult> => {
  const rowId = Number(id);
  const result = await eventDao.softDeleteEventById(rowId, userId);

  if (result.status === 'not-found') {
    return { status: 404, message: 'Event not found' };
  }
  if (result.status === 'already-deleted') {
    return { status: 409, message: 'Event already deleted' };
  }
  // status === 'deleted': notify active attendees that the event is cancelled
  const attendeeUserIds = await eventDao.getAttendeeUserIdsForEvent(rowId);
  const timestamp = new Date().toISOString();
  for (const userId of attendeeUserIds) {
    try {
      bus.emit(BUS_EVENTS.EVENT_CANCELLED, {
        userId,
        eventId: rowId,
        eventTitle: result.event?.title ?? '',
        timestamp,
      });
    } catch (err) {
      console.warn(
        '[events] Failed to emit EVENT_CANCELLED for user',
        userId,
        err
      );
    }
  }
  return { status: 200, event: result.event };
};

/**
 * Restores a soft-deleted event by its ID (dedicated POST /:id/restore flow).
 *
 * @param {number|string} id - The ID of the event to restore.
 * @param {number} [userId] - Authenticated user performing the restore (`updatedBy`).
 * @returns {Promise<EventResponse|null>} The restored event with HH:mm times, or null if not found.
 */
export const restoreEventById = async (
  id: number | string,
  userId?: number
): Promise<EventResponse | null> => {
  const rowId = Number(id);
  const restoredEvent = await eventDao.restoreEventById(rowId, userId);
  if (!restoredEvent) return null;
  return formatEventResponse(restoredEvent);
};
