import globalResponse from '../../../utils/responses&Errors/globalResponse.js';
import handleCatchErrorAsync from '../../../utils/responses&Errors/handleCatchErrorAsync.js';
import * as eventAttendeeService from './service.js';
import type { AttendeeListQuery, UpdateAttendeeStatusInput } from './types.js';

/**
 * Register self for an event.
 *
 * @param {Object} req - Request object
 * @param {Object} req.params - { eventId }
 * @param {number} req.userId - Auth user ID from JWT
 * @param {Object} res - Response object
 */
export const registerForEvent = handleCatchErrorAsync(async (req, res) => {
  const userId = req.userId as number;
  const { eventId } = req.params;
  const { attendee, created } = await eventAttendeeService.register(
    Number(eventId),
    userId
  );
  globalResponse(res, created ? 201 : 200, attendee, 'Registration successful');
});

/**
 * Cancel own registration for an event.
 *
 * @param {Object} req - Request object
 * @param {Object} req.params - { eventId }
 * @param {number} req.userId - Auth user ID from JWT
 * @param {Object} res - Response object
 */
export const cancelRegistration = handleCatchErrorAsync(async (req, res) => {
  const userId = req.userId as number;
  const { eventId } = req.params;
  const attendee = await eventAttendeeService.cancel(Number(eventId), userId);
  globalResponse(res, 200, attendee, 'Registration cancelled');
});

/**
 * List attendees for an event (admin).
 *
 * @param {Object} req - Request object
 * @param {Object} req.params - { eventId }
 * @param {Object} req.safeQuery - { page, limit, status? }
 * @param {Object} res - Response object
 */
export const listEventAttendees = handleCatchErrorAsync(async (req, res) => {
  const { eventId } = req.params;
  // Cast único de la query (page, limit, status?)
  const query = req.safeQuery as AttendeeListQuery;
  const result = await eventAttendeeService.listAttendees(
    Number(eventId),
    query
  );
  globalResponse(res, 200, result);
});

/**
 * Update attendee status (admin).
 *
 * @param {Object} req - Request object
 * @param {Object} req.params - { eventId, attendeeId }
 * @param {Object} req.body - { status, reason? }
 * @param {number} req.userId - Auth user ID from JWT
 * @param {Object} res - Response object
 */
export const updateAttendeeStatus = handleCatchErrorAsync(async (req, res) => {
  const userId = req.userId as number;
  const { eventId, attendeeId } = req.params;
  // Cast único del body ({ status, reason? })
  const { status } = req.body as UpdateAttendeeStatusInput;
  const attendee = await eventAttendeeService.updateAttendeeStatus(
    Number(attendeeId),
    status,
    userId,
    Number(eventId)
  );
  globalResponse(res, 200, attendee, 'Attendee status updated');
});
