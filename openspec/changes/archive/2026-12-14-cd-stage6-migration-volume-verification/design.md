# Design: cd-stage6-migration-volume-verification

## ADR-1: Synthetic vs masked decision

**Decision:** Declare synthetic as single source (archive C11 as no-op) unless PII review mandates masked copy. C11's decision record is the single source of truth; C10 consumes it (context only, not a blocking dependency).

**Rationale:** Synthetic data avoids PII risk. Masked copy is only justified if PII review requires production-like data.

## ADR-2: Volume seed generation

**Decision:** Generate synthetic seed data (~millions of rows + NULLs inherited) for migration volume testing. Never use real production data.

**Rationale:** Real production data in tests is a compliance violation (GDPR, PCI). Synthetic data with realistic volume and NULL patterns catches performance issues.

## ADR-3: Measurement gates

**Decision:** Measure migration duration vs threshold, lock waits, schema diff, and run suite post-migrate. Fail if any threshold exceeded.

**Rationale:** Catches performance regressions and lock contention before production.

## ADR-4: Context-only dependency on C11

**Decision:** C10 references C11's decision record (a document), not the C11 change. No circular dependency.

**Rationale:** Breaks the C10↔C11 cycle. C10 produces the decision record; C11 consumes it.

## Threat Model

| Threat                           | Mitigation                      |
| -------------------------------- | ------------------------------- |
| Real production data in tests    | Synthetic only; compliance gate |
| Migration performance regression | Duration + lock-wait thresholds |
| Schema drift post-migrate        | `prisma diff --exit-code`       |

## Rollback Plan

- Revert to smaller seed dataset. No data loss (synthetic, disposable).
