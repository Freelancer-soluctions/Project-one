# Design

## Context

Project One has fast-check 4.10.2 configured globally via `setupTest.ts` (client and server) with `numRuns` (CI 1000 / local 100), `seed` (CI 42 / local random), and `maxSkipsPerRun: 50`. Five property test files exist (2 client, 3 server) with 34 properties. The CI gate `property-tests` is blocking and path-scoped. Stryker mutation testing is wired (nightly + PR-diff + baseline + trend) and includes property test files in its scope.

The gaps are: (1) mutation jobs don't set `PBT_NUMRUNS` — property tests run at 1000 runs per mutant, creating hidden runtime tax; (2) no generator health guards against silent value-collapse; (3) parsers (mentions, sanitizePrismaMessage) and JWT have no PBT despite being injection surfaces; (4) RSVP state machine only tested pairwise, never as command sequences.

## Goals / Non-Goals

**Goals:**

- Wire explicit `PBT_NUMRUNS` in mutation workflow with documented trade-off
- Add `fc.statistics`/`fc.sample` guards to all domain generators
- Create parser PBT (mentions, sanitizer) with `fc.letrec` for nested HTML
- Create JWT PBT (round-trip, tamper, expiry, alg-confusion)
- Create model-based RSVP test with `fc.commands` + `fc.asyncModelRun`

**Non-Goals:**

- P2 gaps (connector, Redux, date/time, OpenAPI, middleware, DB invariants, race conditions)
- fast-check 5.0 migration
- Stock/attendance model-based (only RSVP in this change)

## Decisions

### D1: Mutation PBT_NUMRUNS value

**Decisión:** Set `PBT_NUMRUNS: '100'` in mutation jobs. At 100 runs, property tests still exercise meaningful input space while reducing per-mutant runtime from ~3s to ~0.3s (estimated 10x reduction).

**Alternativas:** 50 (too shallow, misses edge cases), 500 (still significant runtime tax), 1000 (current default, too expensive for mutation). 100 is the sweet spot for mutation testing where the goal is kill-rate, not exhaustive exploration.

**Razón:** Mutation testing's value is in _which_ mutants survive, not in exhaustive input coverage. 100 runs is sufficient to kill boundary-condition mutants (`<` → `<=`) while keeping runtime affordable.

### D2: Generator health via fc.statistics

**Decisión:** Add a companion property per domain generator that uses `fc.statistics` to verify the accepted/rejected split. Fail if any single outcome exceeds 85%.

**Alternativas:** `fc.sample` (manual eyeballing, not CI-enforceable), custom counter (reinvents what statistics provides). `fc.statistics` is built-in and outputs to step summary.

**Razón:** Catches generator collapse that `maxSkipsPerRun` doesn't (value-collapse vs skip-collapse). Cheap to add (S effort) and immediate value.

### D3: Parser PBT with fc.letrec for HTML

**Decisión:** Use `fc.letrec` to generate nested HTML structures for mention parser tests. Use `fc.string({ unit: 'binary' })` for sanitizer tests to cover injection payloads.

**Alternativas:** Flat `fc.string()` (misses nested HTML and binary injection), manual test cases (doesn't scale). `fc.letrec` is the fast-check-native way to generate recursive structures.

**Razón:** The mention parser handles `<span data-type="mention">` HTML; nested structures and binary payloads are the real attack surface. `fc.letrec` with `depthSize: 'small'` prevents exponential blowup.

### D4: JWT PBT with clock injection

**Decisión:** Test JWT round-trip, tamper, expiry, and alg-confusion using manual `exp` timestamp manipulation in the property (set `exp` to `now ± 1`).

**Alternativas:** Real clock (non-deterministic, flaky), fake timers (interferes with other tests). Manual `exp` manipulation is more reliable in property tests.

**Razón:** Expiry boundary tests need deterministic time. Manipulating the `exp` claim directly (setting it to `now ± 1`) is more reliable than fake timers in property tests.

### D5: Model-based RSVP with fc.commands

**Decisión:** Implement `fc.commands` with a simplified reference model (in-memory set of confirmed/waitlisted/cancelled users) and `fc.asyncModelRun` to execute command sequences against the real SUT.

**Alternativas:** Sequential pairwise tests (already exist, insufficient), `fc.scheduler` (for race conditions, deferred to P2). `fc.commands` is the right tool for state-machine sequence testing.

**Razón:** The RSVP state machine (`validTransitions`: null→CONFIRMED/WAITLIST, WAITLIST→CONFIRMED/CANCELLED) is a classic model-based testing target. Command sequences explore transitions that pairwise tests miss (e.g., register→waitlist→confirm→cancel→register again).

## Risks / Trade-offs

- [Model-based RSVP requires async SUT seams] → If `rsvpService` needs DB, reduce scope to pure `stateMachine.ts` functions (`canTransition`, `getAllowedNextStates`) with a model that mirrors them. The capacity invariant may need service-level testing (deferred to P2 if DB-dependent).
- [Parser PBT with binary strings may be slow] → Use `maxLength: 200` on string generators and `depthSize: 'small'` on `fc.letrec`.
- [JWT library may not be easily testable in isolation] → If `createToken`/`verifyToken` are tightly coupled to Express middleware, extract pure functions first (may require minor refactor).
- [Mutation runtime with PBT_NUMRUNS=100 may still be slow] → Monitor first nightly run; if >30min, reduce to 50 and document.

## Migration Plan

1. Wire `PBT_NUMRUNS` in mutation workflow (S, no code changes)
2. Add generator health properties to existing 5 files (S, additive)
3. Create parser PBT file (M, new file)
4. Create JWT PBT file (M, new file)
5. Create model-based RSVP PBT file (L, new file + possible minor refactor)

No DB changes. No breaking changes. All additive.

## Open Questions

- Does `rsvpService` expose pure functions for register/confirm/cancel without DB? If not, model-based test will be limited to `stateMachine.ts` pure functions.
- What is the current mutation nightly runtime? Needed to validate that `PBT_NUMRUNS: 100` is sufficient.
