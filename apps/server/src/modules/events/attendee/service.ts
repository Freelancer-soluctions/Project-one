import * as attendeeDao from './dao.js';
import { canTransition } from '../stateMachine.js';
import bus, { BUS_EVENTS } from '../../../common/notificationBus.js';
import {
  buildEventStartInstant,
  getBusinessTimeZone,
} from '../businessTimeZone.js';
import { prisma } from '../../../config/db.js';
import ClientError from '../../../utils/responses&Errors/errors.js';
import { Prisma } from '@prisma/client';
import type {
  Attendee,
  AttendeeListQuery,
  AttendeeListResult,
  AttendeeStatus,
  CreateAuditLogInput,
  RegisterResult,
  RegistrationLog,
} from './types.js';

/**
 * Custom error creator with statusCode property for consistent error handling.
 * @param {number} statusCode - HTTP status code
 * @param {string} message - Error message
 * @returns {Error} Error with statusCode property
 */
const createError = (statusCode: number, message: string): ClientError => {
  const error = new ClientError(message, statusCode);
  return error;
};

/**
 * Registers a user for an event.
 *
 * @param {number} eventId - The event ID.
 * @param {number} userId - The user ID.
 * @returns {Promise<Object>} The created or updated attendee record.
 * @throws {Error} If event not found, event is in the past, already registered, or capacity exceeded.
 */
// eslint-disable-next-line max-lines-per-function -- RSVP registration flow is a single transactional unit
export const register = async (
  eventId: number,
  userId: number
): Promise<RegisterResult> => {
  // 1. Find event
  const event = await attendeeDao.findEventById(eventId);
  if (!event) {
    throw createError(404, 'Event not found');
  }
  // Soft-deleted events cannot receive new registrations.
  if (event.deletedAt) {
    throw createError(404, 'Event not found');
  }

  // 2. Check event is not in the past (event start instant in BUSINESS_TIMEZONE)
  const startInstant = buildEventStartInstant(
    event.eventDate,
    event.startTime,
    getBusinessTimeZone()
  );
  if (startInstant < new Date()) {
    throw createError(400, 'Cannot register for past events');
  }

  // 3. Check existing registration — idempotent: if already registered, return current state
  const existing = await attendeeDao.findAttendeeByUserAndEvent(
    eventId,
    userId
  );
  if (existing) {
    if (existing.status === 'CONFIRMED' || existing.status === 'WAITLIST') {
      return { attendee: existing, created: false };
    }
    // If CANCELLED, allow re-registration (will update existing row)
  }

  // 4-5. Decide status and persist inside a transaction that locks the event
  // row, re-reads capacity/count (no stale snapshot) and handles a concurrent
  // same-user double submit via the unique constraint (idempotent 200).
  try {
    // eslint-disable-next-line complexity -- transactional RSVP decision inside locked tx
    const result = await prisma.$transaction(async (tx) => {
      await attendeeDao.lockEventForUpdate(eventId, tx);
      const freshEvent = await attendeeDao.findEventById(eventId, tx);
      if (!freshEvent || freshEvent.deletedAt) {
        throw createError(404, 'Event not found');
      }
      const freshStartInstant = buildEventStartInstant(
        freshEvent.eventDate,
        freshEvent.startTime,
        getBusinessTimeZone()
      );
      if (freshStartInstant < new Date()) {
        throw createError(400, 'Cannot register for past events');
      }

      const freshExisting = await attendeeDao.findAttendeeByUserAndEvent(
        eventId,
        userId,
        tx
      );
      if (
        freshExisting &&
        (freshExisting.status === 'CONFIRMED' ||
          freshExisting.status === 'WAITLIST')
      ) {
        return { attendee: freshExisting, created: false };
      }

      // Determine status based on the fresh capacity/count.
      let status: AttendeeStatus;
      if (freshEvent.capacity === 0) {
        status = 'CONFIRMED';
      } else {
        const confirmedCount = await attendeeDao.countConfirmedAttendees(
          eventId,
          tx
        );
        status =
          confirmedCount >= freshEvent.capacity ? 'WAITLIST' : 'CONFIRMED';
      }

      // Handle capacity check with optimistic lock for CONFIRMED with limited capacity
      if (freshEvent.capacity > 0 && status === 'CONFIRMED') {
        const updatedRows = await attendeeDao.updateEventAttendeeCountWithLock(
          eventId,
          freshEvent.attendeeCount,
          tx
        );
        if (updatedRows === 0) {
          // Race condition - someone else took the spot, put on waitlist
          status = 'WAITLIST';
        }
      }

      let attendee: Attendee;
      const previousStatus = freshExisting?.status || null;

      if (freshExisting) {
        attendee = await attendeeDao.updateAttendeeStatus(
          freshExisting.id,
          status,
          tx
        );
      } else {
        attendee = await attendeeDao.createAttendee(
          { eventId, userId, status },
          tx
        );
      }

      // Optimistic lock already incremented attendeeCount for capacity > 0 above.
      // Only need explicit increment for unlimited capacity (no lock path).
      if (status === 'CONFIRMED' && freshEvent.capacity === 0) {
        await attendeeDao.incrementAttendeeCount(eventId, tx);
      }

      // Create audit log
      await attendeeDao.createAuditLog(
        {
          attendeeId: attendee.id,
          eventId,
          previousStatus,
          newStatus: status,
          changedBy: userId,
        },
        tx
      );

      return { attendee, created: !freshExisting };
    });
    return result;
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      const concurrent = await attendeeDao.findAttendeeByUserAndEvent(
        eventId,
        userId
      );
      if (concurrent) {
        return { attendee: concurrent, created: false };
      }
    }
    throw error;
  }
};

/** Row-lock helper re-exported for callers that promote waitlists in their own tx. */
export const lockEventForUpdate = async (
  eventId: number,
  tx: Prisma.TransactionClient
): Promise<void> => {
  await attendeeDao.lockEventForUpdate(eventId, tx);
};

/**
 * Emits the waitlist-promotion notification to the promoted user.
 * Called AFTER the transaction commits so a rolled-back promotion never
 * notifies the user.
 */
const emitWaitlistPromoted = (
  userId: number,
  eventId: number,
  eventTitle: string
): void => {
  bus.emit(BUS_EVENTS.WAITLIST_PROMOTED, {
    userId,
    eventId,
    eventTitle,
    timestamp: new Date().toISOString(),
  });
};

/**
 * Cancels a user's registration for an event.
 *
 * @param {number} eventId - The event ID.
 * @param {number} userId - The user ID.
 * @returns {Promise<Object>} The updated attendee record with CANCELLED status.
 * @throws {Error} If registration not found, already cancelled, or invalid transition.
 */
export const cancel = async (
  eventId: number,
  userId: number
): Promise<Attendee> => {
  // 1. Find attendee
  const attendee = await attendeeDao.findAttendeeByUserAndEvent(
    eventId,
    userId
  );
  if (!attendee) {
    throw createError(404, 'Registration not found');
  }

  // 2. Already cancelled: idempotent success with existing details
  if (attendee.status === 'CANCELLED') {
    return attendee;
  }

  // 3. Validate state transition
  if (!canTransition(attendee.status, 'CANCELLED')) {
    throw createError(400, `Cannot cancel from ${attendee.status} status`);
  }

  // 3.b Self-service cancellation is only allowed before the event starts
  // (past events: policy documented in docs/modules/events.md; admins can
  // still adjust attendees via PATCH .../attendees/:attendeeId).
  const event = await attendeeDao.findEventById(eventId);
  if (event) {
    const startInstant = buildEventStartInstant(
      event.eventDate,
      event.startTime,
      getBusinessTimeZone()
    );
    if (startInstant < new Date()) {
      throw createError(400, 'Cannot cancel registration for past events');
    }
  }

  // 4. Execute in transaction (event row locked to serialize waitlist FIFO
  // promotion and capacity decrements across concurrent cancellations).
  const result = await prisma.$transaction(async (tx) => {
    await attendeeDao.lockEventForUpdate(eventId, tx);

    const fresh = await attendeeDao.findAttendeeByUserAndEvent(
      eventId,
      userId,
      tx
    );
    if (!fresh) {
      throw createError(404, 'Registration not found');
    }
    if (fresh.status === 'CANCELLED') {
      return { attendee: fresh, promoted: null };
    }

    // Update attendee status to CANCELLED
    const updatedAttendee = await attendeeDao.updateAttendeeStatus(
      fresh.id,
      'CANCELLED',
      tx
    );

    // Decrement count if was CONFIRMED
    if (fresh.status === 'CONFIRMED') {
      await attendeeDao.decrementAttendeeCount(eventId, tx);
    }

    // Create audit log
    await attendeeDao.createAuditLog(
      {
        attendeeId: fresh.id,
        eventId,
        previousStatus: fresh.status,
        newStatus: 'CANCELLED',
        changedBy: userId,
      },
      tx
    );

    // Promote from waitlist if was CONFIRMED
    let promoted: Attendee | null = null;
    if (fresh.status === 'CONFIRMED') {
      promoted = await promoteFromWaitlist(eventId, tx);
    }

    return { attendee: updatedAttendee, promoted };
  });

  if (result.promoted) {
    emitWaitlistPromoted(result.promoted.userId, eventId, event?.title ?? '');
  }

  return result.attendee;
};

/**
 * Lists attendees for an event with pagination and optional status filter.
 *
 * @param {number} eventId - The event ID.
 * @param {Object} query - Query parameters.
 * @param {number} [query.page=1] - Page number (1-based).
 * @param {number} [query.limit=20] - Items per page.
 * @param {string} [query.status] - Optional status filter (CONFIRMED, WAITLIST, CANCELLED).
 * @returns {Promise<Object>} Paginated result: { data, total, page, limit, totalPages }.
 */
export const listAttendees = async (
  eventId: number,
  query: AttendeeListQuery
): Promise<AttendeeListResult> => {
  const event = await attendeeDao.findEventById(eventId);
  if (!event || event.deletedAt) {
    throw createError(404, 'Event not found');
  }
  return attendeeDao.listAttendees(eventId, query);
};

/**
 * Updates an attendee's status (admin operation).
 *
 * @param {number} attendeeId - The attendee ID.
 * @param {string} newStatus - The new status (CONFIRMED, WAITLIST, CANCELLED).
 * @param {number} adminUserId - The admin user ID making the change.
 * @returns {Promise<Object>} The updated attendee record.
 * @throws {Error} If attendee not found, already in target status, invalid transition, or capacity exceeded.
 */
// eslint-disable-next-line max-lines-per-function -- admin status update is a single transactional unit
export const updateAttendeeStatus = async (
  attendeeId: number,
  newStatus: AttendeeStatus,
  adminUserId: number,
  eventIdScope?: number
): Promise<Attendee> => {
  // 1. Find attendee
  const attendee = await attendeeDao.findAttendeeById(attendeeId);
  if (
    !attendee ||
    (eventIdScope !== undefined && attendee.eventId !== Number(eventIdScope))
  ) {
    throw createError(404, 'Attendee not found');
  }

  // 2. Check if already in target status
  if (attendee.status === newStatus) {
    throw createError(409, `Attendee already has status ${newStatus}`);
  }

  // 3. Validate state transition
  if (!canTransition(attendee.status, newStatus)) {
    throw createError(
      400,
      `Cannot transition from ${attendee.status} to ${newStatus}`
    );
  }

  const eventId = attendee.eventId;
  let previousStatus: AttendeeStatus = attendee.status;
  const event = await attendeeDao.findEventById(eventId);
  if (!event || event.deletedAt) {
    throw createError(404, 'Event not found');
  }
  let transitionEventTitle = event.title ?? '';

  // 4. Execute in transaction: lock the event row so the capacity check and
  // count updates are serialized (no TOCTOU oversell), and emit notifications
  // only after the transaction commits.
  // eslint-disable-next-line complexity -- transactional admin status update
  const result = await prisma.$transaction(async (tx) => {
    await attendeeDao.lockEventForUpdate(eventId, tx);
    const freshEvent = await attendeeDao.findEventById(eventId, tx);
    if (!freshEvent || freshEvent.deletedAt) {
      throw createError(404, 'Event not found');
    }
    const freshAttendee = await attendeeDao.findAttendeeById(attendeeId, tx);
    if (
      !freshAttendee ||
      (eventIdScope !== undefined &&
        freshAttendee.eventId !== Number(eventIdScope))
    ) {
      throw createError(404, 'Attendee not found');
    }
    if (freshAttendee.status === newStatus) {
      throw createError(409, `Attendee already has status ${newStatus}`);
    }
    if (!canTransition(freshAttendee.status, newStatus)) {
      throw createError(
        400,
        `Cannot transition from ${freshAttendee.status} to ${newStatus}`
      );
    }
    previousStatus = freshAttendee.status;
    transitionEventTitle = freshEvent.title ?? transitionEventTitle;

    if (newStatus === 'CONFIRMED' && freshEvent.capacity > 0) {
      const confirmedCount = await attendeeDao.countConfirmedAttendees(
        eventId,
        tx
      );
      if (confirmedCount >= freshEvent.capacity) {
        throw createError(409, 'Event is at capacity');
      }
    }

    // Update attendee status
    const updatedAttendee = await attendeeDao.updateAttendeeStatus(
      attendeeId,
      newStatus,
      tx
    );

    // Adjust attendee count
    if (previousStatus === 'CONFIRMED' && newStatus !== 'CONFIRMED') {
      // Was confirmed, now not confirmed - decrement
      await attendeeDao.decrementAttendeeCount(eventId, tx);
    } else if (previousStatus !== 'CONFIRMED' && newStatus === 'CONFIRMED') {
      // Was not confirmed, now confirmed - increment
      await attendeeDao.incrementAttendeeCount(eventId, tx);
    }

    // Create audit log
    await attendeeDao.createAuditLog(
      {
        attendeeId,
        eventId,
        previousStatus,
        newStatus,
        changedBy: adminUserId,
      },
      tx
    );

    // If changed from CONFIRMED to CANCELLED, promote from waitlist
    let promoted: Attendee | null = null;
    if (previousStatus === 'CONFIRMED' && newStatus === 'CANCELLED') {
      promoted = await promoteFromWaitlist(eventId, tx);
    }

    return { updatedAttendee, promoted };
  });

  // Post-commit notifications (task 5.4).
  if (result.promoted) {
    emitWaitlistPromoted(result.promoted.userId, eventId, transitionEventTitle);
  }
  if (previousStatus === 'WAITLIST' && newStatus === 'CONFIRMED') {
    emitWaitlistPromoted(attendee.userId, eventId, transitionEventTitle);
  }

  return result.updatedAttendee;
};

/**
 * Promotes the earliest waitlisted attendee to CONFIRMED (FIFO).
 * Called inside an existing transaction whose caller holds the event row lock
 * (`lockEventForUpdate`) so two concurrent promotions cannot pick the same row.
 * Notification emission is the caller's responsibility, after commit.
 *
 * @param {number} eventId - The event ID.
 * @param {Prisma.TransactionClient} tx - Prisma transaction client.
 * @returns {Promise<Object|null>} The promoted attendee or null if no waitlist.
 */
export const promoteFromWaitlist = async (
  eventId: number,
  tx: Prisma.TransactionClient
): Promise<Attendee | null> => {
  // 1. Find earliest waitlisted attendee
  const waitlistAttendee = await attendeeDao.findEarliestWaitlist(eventId, tx);
  if (!waitlistAttendee) {
    return null;
  }

  // 2. Update status to CONFIRMED
  const promotedAttendee = await attendeeDao.updateAttendeeStatus(
    waitlistAttendee.id,
    'CONFIRMED',
    tx
  );

  // 3. Increment attendee count
  await attendeeDao.incrementAttendeeCount(eventId, tx);

  // 4. Create audit log (changedBy: null for system promotion)
  await attendeeDao.createAuditLog(
    {
      attendeeId: waitlistAttendee.id,
      eventId,
      previousStatus: 'WAITLIST',
      newStatus: 'CONFIRMED',
      changedBy: null,
    },
    tx
  );

  return promotedAttendee;
};

/**
 * Creates an audit log entry for attendee status changes.
 *
 * @param {number} attendeeId - The attendee ID.
 * @param {number} eventId - The event ID.
 * @param {string|null} previousStatus - The previous status.
 * @param {string} newStatus - The new status.
 * @param {number|null} changedBy - The user ID who made the change (null for system).
 * @param {Prisma.TransactionClient} [tx] - Optional Prisma transaction client.
 * @returns {Promise<Object>} The created audit log entry.
 */
export const createAuditLog = async (
  attendeeId: number,
  eventId: number,
  previousStatus: CreateAuditLogInput['previousStatus'],
  newStatus: string,
  changedBy: CreateAuditLogInput['changedBy'],
  tx?: Prisma.TransactionClient
): Promise<RegistrationLog> => {
  return attendeeDao.createAuditLog(
    {
      attendeeId,
      eventId,
      previousStatus,
      newStatus,
      changedBy,
    },
    tx
  );
};
