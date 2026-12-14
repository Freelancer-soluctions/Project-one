# Design: cd-stage6-masked-data-copy

## ADR-1: Conditional (phase 2 of data verification)

**Decision:** This is the conditional phase 2 of Stage 6 data verification. Phase 1 (synthetic seed) is in C10. If synthetic is accepted, C11 is archived as no-op (synthetic declared as single source).

**Rationale:** The "copia enmascarada" requirement may be satisfied by synthetic data. Masked copy is only needed if PII review mandates it.

## ADR-2: Never real production data without masking

**Decision:** Immutable rule: "never real production data without masking" as a spec with scenarios. Masking verification must pass before use.

**Rationale:** PII exposure is a compliance violation. Masking is a hard gate, not a best-effort step.

## ADR-3: Delta spec (data-masking-pipeline)

**Decision:** This change justifies a delta spec (`data-masking-pipeline`) because the masking rule is a behavioral contract with scenarios.

**Rationale:** Unlike C9/C10 (measurement gates), C11 defines a behavioral contract (masking rules) that must be verified.

## ADR-4: Context-only dependency on C10

**Decision:** C11 references C10's decision record (a document), not the C10 change. C11 does not block on C10.

**Rationale:** Breaks the circular dependency. C10 produces the decision record; C11 consumes it.

## Threat Model

| Threat                                   | Mitigation                              |
| ---------------------------------------- | --------------------------------------- |
| PII exposure if masking fails silently   | Masking verification gate (fail-closed) |
| RDS extension unavailable                | External pipeline complexity documented |
| Masking rule regression on schema change | New columns unmasked by default → alert |

## Rollback Plan

- Revert to synthetic-only data (phase 1). No data loss (masked copy is derived).
