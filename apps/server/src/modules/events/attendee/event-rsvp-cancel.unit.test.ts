import { describe, it, expect, beforeEach, vi } from 'vitest';
import * as eventAttendeeService from './service.js';
import * as attendeeDao from './dao.js';
const mockedAttendeeDao = vi.mocked(attendeeDao);
import {
  attendeeRow,
  auditLogRow,
  eventCapacityRow,
  eventRow,
} from './rsvp-fixtures.js';
import * as stateMachine from '../stateMachine.js';
const mockedStateMachine = vi.mocked(stateMachine);
import bus, { BUS_EVENTS } from '../../../common/notificationBus.js';

vi.mock('./dao.js', () => ({
  findEventById: vi.fn(),
  findAttendeeByUserAndEvent: vi.fn(),
  updateAttendeeStatus: vi.fn(),
  decrementAttendeeCount: vi.fn(),
  createAuditLog: vi.fn(),
  findEarliestWaitlist: vi.fn(),
  incrementAttendeeCount: vi.fn(),
  lockEventForUpdate: vi.fn(),
}));

vi.mock('../stateMachine.js', () => ({
  canTransition: vi.fn(() => true),
  getAllowedNextStates: vi.fn(() => []),
}));

const { transactionMock } = vi.hoisted(() => ({
  transactionMock: vi.fn((cb: (tx: unknown) => unknown) => cb({})),
}));

vi.mock('../../../config/db.js', () => ({
  prisma: {
    $transaction: transactionMock,
  },
  Prisma: {},
}));

describe('Event RSVP — cancel', () => {
  const mockConfirmed = attendeeRow({ id: 1, userId: 1 });
  const mockWaitlist = attendeeRow({ id: 2, userId: 2, status: 'WAITLIST' });
  const mockCancelled = attendeeRow({ id: 3, userId: 3, status: 'CANCELLED' });

  beforeEach(() => {
    vi.clearAllMocks();
    mockedAttendeeDao.findEventById.mockResolvedValue(eventCapacityRow());
  });

  it('throws 404 if registration not found', async () => {
    mockedAttendeeDao.findAttendeeByUserAndEvent.mockResolvedValue(null);
    await expect(eventAttendeeService.cancel(1, 999)).rejects.toThrow(
      'Registration not found'
    );
  });

  it('returns existing attendee idempotently if already cancelled', async () => {
    mockedAttendeeDao.findAttendeeByUserAndEvent.mockResolvedValue(
      mockCancelled
    );
    const result = await eventAttendeeService.cancel(1, 3);
    expect(result).toEqual(mockCancelled);
    expect(mockedAttendeeDao.updateAttendeeStatus).not.toHaveBeenCalled();
  });

  it('throws 400 if invalid transition', async () => {
    mockedStateMachine.canTransition.mockReturnValue(false);
    mockedAttendeeDao.findAttendeeByUserAndEvent.mockResolvedValue(
      mockConfirmed
    );
    await expect(eventAttendeeService.cancel(1, 1)).rejects.toThrow(
      'Cannot cancel from CONFIRMED status'
    );
  });

  it('cancels CONFIRMED — decrements count, promotes waitlist', async () => {
    mockedStateMachine.canTransition.mockReturnValue(true);
    mockedAttendeeDao.findAttendeeByUserAndEvent.mockResolvedValue(
      mockConfirmed
    );
    mockedAttendeeDao.updateAttendeeStatus.mockResolvedValue({
      ...mockConfirmed,
      status: 'CANCELLED',
    });
    mockedAttendeeDao.decrementAttendeeCount.mockResolvedValue(eventRow());
    mockedAttendeeDao.createAuditLog.mockResolvedValue(auditLogRow());
    mockedAttendeeDao.findEarliestWaitlist.mockResolvedValue(null);

    const result = await eventAttendeeService.cancel(1, 1);

    expect(mockedAttendeeDao.updateAttendeeStatus).toHaveBeenCalledWith(
      1,
      'CANCELLED',
      expect.anything()
    );
    expect(mockedAttendeeDao.decrementAttendeeCount).toHaveBeenCalledWith(
      1,
      expect.anything()
    );
    expect(mockedAttendeeDao.createAuditLog).toHaveBeenCalled();
    expect(result.status).toBe('CANCELLED');
  });

  it('cancels WAITLIST — no count decrement, no waitlist promotion', async () => {
    mockedStateMachine.canTransition.mockReturnValue(true);
    mockedAttendeeDao.findAttendeeByUserAndEvent.mockResolvedValue(
      mockWaitlist
    );
    mockedAttendeeDao.updateAttendeeStatus.mockResolvedValue({
      ...mockWaitlist,
      status: 'CANCELLED',
    });
    mockedAttendeeDao.createAuditLog.mockResolvedValue(auditLogRow());

    const result = await eventAttendeeService.cancel(1, 2);

    expect(mockedAttendeeDao.updateAttendeeStatus).toHaveBeenCalledWith(
      2,
      'CANCELLED',
      expect.anything()
    );
    expect(mockedAttendeeDao.decrementAttendeeCount).not.toHaveBeenCalled();
    expect(mockedAttendeeDao.findEarliestWaitlist).not.toHaveBeenCalled();
    expect(mockedAttendeeDao.createAuditLog).toHaveBeenCalled();
    expect(result.status).toBe('CANCELLED');
  });

  it('promotes first waitlisted when cancelling CONFIRMED with waitlist', async () => {
    const waitlistUser = attendeeRow({
      id: 10,
      userId: 10,
      status: 'WAITLIST',
    });
    mockedStateMachine.canTransition.mockReturnValue(true);
    mockedAttendeeDao.findAttendeeByUserAndEvent.mockResolvedValue(
      mockConfirmed
    );
    mockedAttendeeDao.updateAttendeeStatus
      .mockResolvedValueOnce({ ...mockConfirmed, status: 'CANCELLED' }) // cancel
      .mockResolvedValueOnce({ ...waitlistUser, status: 'CONFIRMED' }); // promote
    mockedAttendeeDao.decrementAttendeeCount.mockResolvedValue(eventRow());
    mockedAttendeeDao.createAuditLog.mockResolvedValue(auditLogRow());
    mockedAttendeeDao.findEarliestWaitlist.mockResolvedValue(waitlistUser);
    mockedAttendeeDao.incrementAttendeeCount.mockResolvedValue(eventRow());

    await eventAttendeeService.cancel(1, 1);

    // updateAttendeeStatus called twice: cancel + promote
    expect(mockedAttendeeDao.updateAttendeeStatus).toHaveBeenCalledTimes(2);
    expect(mockedAttendeeDao.updateAttendeeStatus).toHaveBeenNthCalledWith(
      1,
      1,
      'CANCELLED',
      expect.anything()
    );
    expect(mockedAttendeeDao.updateAttendeeStatus).toHaveBeenNthCalledWith(
      2,
      10,
      'CONFIRMED',
      expect.anything()
    );
    expect(mockedAttendeeDao.decrementAttendeeCount).toHaveBeenCalledWith(
      1,
      expect.anything()
    );
    expect(mockedAttendeeDao.incrementAttendeeCount).toHaveBeenCalledWith(
      1,
      expect.anything()
    );
  });

  it('does not emit waitlist-promoted if the transaction fails (post-commit emission)', async () => {
    const waitlistUser = attendeeRow({
      id: 10,
      userId: 10,
      status: 'WAITLIST',
    });
    mockedStateMachine.canTransition.mockReturnValue(true);
    mockedAttendeeDao.findAttendeeByUserAndEvent.mockResolvedValue(
      mockConfirmed
    );
    mockedAttendeeDao.updateAttendeeStatus
      .mockResolvedValueOnce({ ...mockConfirmed, status: 'CANCELLED' })
      .mockResolvedValueOnce({ ...waitlistUser, status: 'CONFIRMED' });
    mockedAttendeeDao.decrementAttendeeCount.mockResolvedValue(eventRow());
    mockedAttendeeDao.createAuditLog.mockResolvedValue(auditLogRow());
    mockedAttendeeDao.findEarliestWaitlist.mockResolvedValue(waitlistUser);
    mockedAttendeeDao.incrementAttendeeCount.mockResolvedValue(eventRow());
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    transactionMock.mockImplementationOnce(
      async (cb: (tx: unknown) => unknown) => {
        await cb({});
        throw new Error('commit failed');
      }
    );
    const received: unknown[] = [];
    const listener = (payload: unknown) => received.push(payload);
    bus.on(BUS_EVENTS.WAITLIST_PROMOTED, listener);
    try {
      await expect(eventAttendeeService.cancel(1, 1)).rejects.toThrow(
        'commit failed'
      );
      expect(received).toHaveLength(0);
    } finally {
      bus.off(BUS_EVENTS.WAITLIST_PROMOTED, listener);
      errorSpy.mockRestore();
    }
  });

  it('rejects self-service cancellation for past events (400)', async () => {
    const pastEvent = eventCapacityRow({
      id: 1,
      eventDate: new Date('2020-01-01T00:00:00.000Z'),
    });
    mockedAttendeeDao.findEventById.mockResolvedValue(pastEvent);
    mockedAttendeeDao.findAttendeeByUserAndEvent.mockResolvedValue(
      mockConfirmed
    );

    await expect(eventAttendeeService.cancel(1, 1)).rejects.toThrow(
      'Cannot cancel registration for past events'
    );
    expect(mockedAttendeeDao.updateAttendeeStatus).not.toHaveBeenCalled();
  });
});
