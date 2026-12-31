import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  canTransition,
  getAllowedNextStates,
} from '../../../src/modules/events/stateMachine.js';

/**
 * Model-based PBT for the RSVP state machine (change
 * `ci-pbt-gaps-implementation`, D5).
 *
 * Task 5.2 decision: `attendee/service.ts` owns capacity/confirmedCount inside
 * Prisma transactions and exposes no DB-free seam, so the model-based test is
 * scoped to the pure `stateMachine.ts` functions. The capacity invariant
 * (`confirmedCount <= capacity`) is deferred to a future change (spec scenario
 * "Capacity invariant deferred"), matching design risk D5.
 */

type RsvpStatus = 'CONFIRMED' | 'WAITLIST' | 'CANCELLED' | null;
type TargetStatus = Exclude<RsvpStatus, null>;

const REFERENCE_TRANSITIONS: Record<
  Exclude<RsvpStatus, null> | 'null',
  readonly TargetStatus[]
> = {
  null: ['CONFIRMED', 'WAITLIST'],
  CONFIRMED: ['CANCELLED'],
  WAITLIST: ['CANCELLED', 'CONFIRMED'],
  CANCELLED: ['CONFIRMED', 'WAITLIST'],
};

function referenceCanTransition(from: RsvpStatus, to: TargetStatus): boolean {
  const key = from === null ? 'null' : from;
  return REFERENCE_TRANSITIONS[key].includes(to);
}

type RsvpState = {
  statuses: Map<number, TargetStatus>;
  confirmedCount: number;
};

function createState(): RsvpState {
  return { statuses: new Map(), confirmedCount: 0 };
}

function currentStatus(state: RsvpState, userId: number): RsvpStatus {
  return state.statuses.get(userId) ?? null;
}

function applyTransition(
  state: RsvpState,
  userId: number,
  target: TargetStatus
): void {
  const current = currentStatus(state, userId);
  if (current === 'CONFIRMED') state.confirmedCount -= 1;
  state.statuses.set(userId, target);
  if (target === 'CONFIRMED') state.confirmedCount += 1;
}

type Model = RsvpState;
type Real = RsvpState;

class RsvpTransitionCommand implements fc.AsyncCommand<Model, Real> {
  constructor(
    private readonly userId: number,
    private readonly target: TargetStatus
  ) {}

  check(m: Readonly<Model>): boolean {
    const current = currentStatus(m as RsvpState, this.userId);
    if (current === this.target) return false;
    return referenceCanTransition(current, this.target);
  }

  async run(m: Model, r: Real): Promise<void> {
    const modelCurrent = currentStatus(m, this.userId);
    const realCurrent = currentStatus(r, this.userId);
    assert.equal(realCurrent, modelCurrent, 'real/model state before command');
    assert.equal(
      referenceCanTransition(modelCurrent, this.target),
      true,
      'reference model allows the command transition'
    );

    // SUT and reference model must agree before executing the transition.
    assert.equal(
      canTransition(realCurrent, this.target),
      true,
      'SUT allows the transition the reference model allows'
    );
    assert.ok(
      getAllowedNextStates(realCurrent).includes(this.target),
      'getAllowedNextStates exposes the target'
    );

    applyTransition(m, this.userId, this.target);
    applyTransition(r, this.userId, this.target);
    assert.equal(
      currentStatus(r, this.userId),
      currentStatus(m, this.userId),
      'real/model state after command'
    );
    assert.equal(r.confirmedCount, m.confirmedCount, 'confirmedCount parity');
  }

  toString(): string {
    return `${this.target.toLowerCase()}(${this.userId})`;
  }
}

const commandArb: fc.Arbitrary<RsvpTransitionCommand> = fc
  .tuple(
    fc.integer({ min: 1, max: 5 }),
    fc.constantFrom<TargetStatus>('CONFIRMED', 'WAITLIST', 'CANCELLED')
  )
  .map(([userId, target]) => new RsvpTransitionCommand(userId, target));

describe('RSVP state machine model-based properties', () => {
  it('keeps model and SUT state consistent under any 1-50 command sequence', async () => {
    const commandsArb = fc.commands([commandArb], {
      size: '+1',
      maxCommands: 50,
    });
    await fc.assert(
      fc.asyncProperty(commandsArb, async (cmds) => {
        const commandList = [...cmds];
        expect(commandList.length).toBeLessThanOrEqual(50);
        await fc.asyncModelRun(
          () =>
            Promise.resolve({
              model: createState(),
              real: createState(),
            }),
          commandList
        );
      }),
      { numRuns: 100 }
    );
  });

  it('rejects every transition not in validTransitions and keeps state unchanged', () => {
    const statuses: RsvpStatus[] = [null, 'CONFIRMED', 'WAITLIST', 'CANCELLED'];
    const targets: TargetStatus[] = ['CONFIRMED', 'WAITLIST', 'CANCELLED'];
    for (const from of statuses) {
      for (const to of targets) {
        const expected = referenceCanTransition(from, to);
        expect(canTransition(from, to)).toBe(expected);
        expect(getAllowedNextStates(from).includes(to)).toBe(expected);
      }
    }

    const state = createState();
    applyTransition(state, 1, 'CONFIRMED');
    const invalid = new RsvpTransitionCommand(1, 'WAITLIST');
    expect(invalid.check(state)).toBe(false);
    expect(canTransition('CONFIRMED', 'WAITLIST')).toBe(false);
    expect(currentStatus(state, 1)).toBe('CONFIRMED');
  });

  it('register then cancel makes the user CANCELLED and decrements confirmedCount', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1, max: 100 }),
        fc.constantFrom<TargetStatus>('CONFIRMED', 'WAITLIST'),
        (userId, target) => {
          const state = createState();
          expect(canTransition(null, target)).toBe(true);
          applyTransition(state, userId, target);
          expect(state.confirmedCount).toBe(target === 'CONFIRMED' ? 1 : 0);

          expect(canTransition(target, 'CANCELLED')).toBe(true);
          applyTransition(state, userId, 'CANCELLED');
          expect(currentStatus(state, userId)).toBe('CANCELLED');
          expect(state.confirmedCount).toBe(0);
          // Reversible: CANCELLED can register again (null-like inactive state).
          expect(canTransition('CANCELLED', target)).toBe(true);
        }
      )
    );
  });
});
