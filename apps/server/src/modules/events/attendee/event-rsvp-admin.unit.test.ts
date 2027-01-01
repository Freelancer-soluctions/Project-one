import { describe, it, expect, beforeEach, vi } from 'vitest';
import * as eventAttendeeService from './service.js';
import * as attendeeDao from './dao.js';
const mockedAttendeeDao = vi.mocked(attendeeDao);
import {
  attendeeWithUserRow,
  auditLogRow,
  eventCapacityRow,
  eventRow,
} from './rsvp-fixtures.js';
import * as stateMachine from '../stateMachine.js';
const mockedStateMachine = vi.mocked(stateMachine);

vi.mock('./dao.js', () => ({
  findAttendeeById: vi.fn(),
  findEventById: vi.fn(),
  countConfirmedAttendees: vi.fn(),
  updateAttendeeStatus: vi.fn(),
  decrementAttendeeCount: vi.fn(),
  incrementAttendeeCount: vi.fn(),
  createAuditLog: vi.fn(),
  findEarliestWaitlist: vi.fn(),
  lockEventForUpdate: vi.fn(),
  listAttendees: vi.fn(),
}));

vi.mock('../stateMachine.js', () => ({
  canTransition: vi.fn(() => true),
  getAllowedNextStates: vi.fn(() => []),
}));

vi.mock('../../../config/db.js', () => ({
  prisma: {
    $transaction: vi.fn((cb) => cb({})),
  },
  Prisma: {},
}));

describe('Event RSVP — admin updateAttendeeStatus', () => {
  const mockAttendee = attendeeWithUserRow({
    id: 1,
    userId: 5,
    status: 'WAITLIST',
  });
  const mockEvent = eventCapacityRow({
    id: 1,
    capacity: 10,
    attendeeCount: 10,
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('throws 404 for attendee not found or belonging to another event', async () => {
    mockedAttendeeDao.findAttendeeById.mockResolvedValue(null);
    await expect(
      eventAttendeeService.updateAttendeeStatus(999, 'CONFIRMED', 1)
    ).rejects.toThrow('Attendee not found');

    mockedAttendeeDao.findAttendeeById.mockResolvedValue({
      ...mockAttendee,
      eventId: 99,
    });
    await expect(
      eventAttendeeService.updateAttendeeStatus(1, 'CANCELLED', 1, 1)
    ).rejects.toThrow('Attendee not found');
  });

  it('listAttendees throws 404 when the event does not exist', async () => {
    mockedAttendeeDao.findEventById.mockResolvedValue(null);
    await expect(
      eventAttendeeService.listAttendees(123, { page: 1, limit: 20 })
    ).rejects.toThrow('Event not found');
    expect(mockedAttendeeDao.listAttendees).not.toHaveBeenCalled();
  });

  it('throws 404 if attendee not found', async () => {
    mockedAttendeeDao.findAttendeeById.mockResolvedValue(null);
    await expect(
      eventAttendeeService.updateAttendeeStatus(999, 'CONFIRMED', 1)
    ).rejects.toThrow('Attendee not found');
  });

  it('throws 409 if attendee already has target status', async () => {
    mockedAttendeeDao.findAttendeeById.mockResolvedValue({
      ...mockAttendee,
      status: 'CONFIRMED',
    });
    await expect(
      eventAttendeeService.updateAttendeeStatus(1, 'CONFIRMED', 1)
    ).rejects.toThrow('Attendee already has status CONFIRMED');
  });

  it('throws 400 if invalid transition', async () => {
    mockedStateMachine.canTransition.mockReturnValue(false);
    mockedAttendeeDao.findAttendeeById.mockResolvedValue(mockAttendee);
    await expect(
      eventAttendeeService.updateAttendeeStatus(1, 'CANCELLED', 1)
    ).rejects.toThrow('Cannot transition from WAITLIST to CANCELLED');
  });

  it('throws 409 when promoting to CONFIRMED at capacity', async () => {
    mockedStateMachine.canTransition.mockReturnValue(true);
    mockedAttendeeDao.findAttendeeById.mockResolvedValue(mockAttendee);
    mockedAttendeeDao.findEventById.mockResolvedValue(mockEvent);
    mockedAttendeeDao.countConfirmedAttendees.mockResolvedValue(10); // at capacity

    await expect(
      eventAttendeeService.updateAttendeeStatus(1, 'CONFIRMED', 1)
    ).rejects.toThrow('Event is at capacity');
  });

  it('promotes WAITLIST to CONFIRMED — increments count', async () => {
    mockedStateMachine.canTransition.mockReturnValue(true);
    mockedAttendeeDao.findAttendeeById.mockResolvedValue(mockAttendee);
    mockedAttendeeDao.findEventById.mockResolvedValue(mockEvent);
    mockedAttendeeDao.countConfirmedAttendees.mockResolvedValue(5); // room available
    mockedAttendeeDao.updateAttendeeStatus.mockResolvedValue({
      ...mockAttendee,
      status: 'CONFIRMED',
    });
    mockedAttendeeDao.incrementAttendeeCount.mockResolvedValue(eventRow());
    mockedAttendeeDao.createAuditLog.mockResolvedValue(auditLogRow());

    const result = await eventAttendeeService.updateAttendeeStatus(
      1,
      'CONFIRMED',
      1
    );

    expect(mockedAttendeeDao.updateAttendeeStatus).toHaveBeenCalledWith(
      1,
      'CONFIRMED',
      expect.anything()
    );
    expect(mockedAttendeeDao.incrementAttendeeCount).toHaveBeenCalledWith(
      1,
      expect.anything()
    );
    expect(mockedAttendeeDao.createAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ attendeeId: 1, changedBy: 1 }),
      expect.anything()
    );
    expect(result.status).toBe('CONFIRMED');
  });

  it('changes CONFIRMED to CANCELLED — decrements count, promotes waitlist', async () => {
    const confirmedAttendee = attendeeWithUserRow({
      id: 2,
      userId: 6,
    });
    mockedStateMachine.canTransition.mockReturnValue(true);
    mockedAttendeeDao.findAttendeeById.mockResolvedValue(confirmedAttendee);
    mockedAttendeeDao.updateAttendeeStatus.mockResolvedValue({
      ...confirmedAttendee,
      status: 'CANCELLED',
    });
    mockedAttendeeDao.decrementAttendeeCount.mockResolvedValue(eventRow());
    mockedAttendeeDao.createAuditLog.mockResolvedValue(auditLogRow());
    mockedAttendeeDao.findEarliestWaitlist.mockResolvedValue(null);

    const result = await eventAttendeeService.updateAttendeeStatus(
      2,
      'CANCELLED',
      1
    );

    expect(mockedAttendeeDao.decrementAttendeeCount).toHaveBeenCalledWith(
      1,
      expect.anything()
    );
    expect(mockedAttendeeDao.createAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        previousStatus: 'CONFIRMED',
        newStatus: 'CANCELLED',
        changedBy: 1,
      }),
      expect.anything()
    );
    expect(result.status).toBe('CANCELLED');
  });

  it('changes CONFIRMED to CANCELLED with waitlist — triggers promotion', async () => {
    const confirmedAttendee = attendeeWithUserRow({
      id: 2,
      userId: 6,
    });
    const waitlistAttendee = attendeeWithUserRow({
      id: 10,
      userId: 20,
      status: 'WAITLIST',
    });
    mockedStateMachine.canTransition.mockReturnValue(true);
    mockedAttendeeDao.findAttendeeById.mockResolvedValue(confirmedAttendee);
    mockedAttendeeDao.updateAttendeeStatus
      .mockResolvedValueOnce({ ...confirmedAttendee, status: 'CANCELLED' })
      .mockResolvedValueOnce({ ...waitlistAttendee, status: 'CONFIRMED' });
    mockedAttendeeDao.decrementAttendeeCount.mockResolvedValue(eventRow());
    mockedAttendeeDao.createAuditLog.mockResolvedValue(auditLogRow());
    mockedAttendeeDao.findEarliestWaitlist.mockResolvedValue(waitlistAttendee);
    mockedAttendeeDao.incrementAttendeeCount.mockResolvedValue(eventRow());

    await eventAttendeeService.updateAttendeeStatus(2, 'CANCELLED', 1);

    expect(mockedAttendeeDao.updateAttendeeStatus).toHaveBeenCalledTimes(2);
    expect(mockedAttendeeDao.decrementAttendeeCount).toHaveBeenCalled();
    expect(mockedAttendeeDao.incrementAttendeeCount).toHaveBeenCalled();
  });
});
