# Change: cd-stage6-masked-data-copy

## Why

Stage 6 requires verification with production-volume data, but the doc explicitly marks "quién genera y refresca la copia enmascarada" as **undefined**. This change resolves that gap: it defines who generates the masked copy, how, with what refresh cadence, and where it is stored. It is the **conditional phase 2** of the Stage 6 data verification (phase 1 = synthetic seed in C10). Without this, the "copia enmascarada" requirement of the box remains unimplemented and the gap stays open.

## What Changes

- **Decision record**: synthetic (C10 only, no PII, no risk) vs masked copy (C11). If synthetic is accepted, C11 is archived as no-op (synthetic declared as single source). C11's decision record is the single source of truth; C10 consumes it.
- **Option A (recommended as phase 2): PostgreSQL Anonymizer (`anon`)**: declarative masking rules per column/role, **Replica Masking** (≥2.3, logical replication → refreshable masked clone — directly answers "refresh"), `pg_dump_anon` for static dumps. Restriction to verify: availability of the extension in **RDS** (not in RDS allowed extensions list → masking likely runs _outside_ RDS: dump → ephemeral container with `anon` → restore in staging/volume DB; verify before committing to design).
- **Option B: synthetic only** (already covered by C10) → C11 becomes no-op/conditional: declare synthetic as single source, archive C11.
- **Option C: Presidio (Microsoft)** — only if masking must be code-aware on free text (heavier; not a DB tool). `pg_anon`: discarded, absorbed by PostgreSQL Anonymizer.
- **Cadence**: daily/weekly/manual (decision). Default: weekly. Refresh concurrency: one refresh at a time (advisory lock).
- **Storage**: S3 with encryption (SSE-KMS, versioning, public-access block, bucket policy) / RDS snapshot copied and masked.
- **PII review/audit**: security review (OWASP/PIA) **before** implementation (Phase 0 gate).
- **Immutable rule**: "never real production data without masking" as a spec with scenarios (this is why C11 justifies a delta spec, unlike C9/C10).
- **PII column inventory + data dictionary**: identify which columns/tables contain PII before defining masking rules; map masking rules to business rules (RN-xxx).
- **Fail-closed enforcement**: `scripts/ci/masked-data-verify.mjs` (+ tests) that samples the masked copy for unmasked PII and exits non-zero on detection; wired into `stage6-testing-complete`.
- **Rollback**: revert to last known-good masked snapshot / synthetic seed; alerting; runbook.
- **Dependencies**: C5 (RDS/snapshots/S3/KMS/IAM), C10 (volume verification, synthetic-vs-masked decision), C3 (staging RDS + one-off task pattern), security review (OWASP/PIA), AWS hitos 7.x.

## Non-Goals (scope boundary)

- Synthetic seed generation (→ C10).
- Migration measurement (→ C10).
- IaC/Terraform provisioning (→ C5).
- Production `migrate deploy` (→ Stage 10).
- Secret scanning changes (→ already covered by `pre-commit-secret-gate` / `ci-secret-scanning`).
- App code changes (none in ECS path).

## Impact

- Affected specs: new capability `data-masking-pipeline` (ADDED requirements: never unmasked prod data, masking rules, refresh cadence, storage, PII review)
- Affected code: new `scripts/ci/masked-data-refresh.mjs`, new `scripts/ci/masked-data-verify.mjs`, new workflow or ECS task, `docs/ci-cd/`
- Esfuerzo: **L** (large)
- Bloqueante para: none (conditional; if synthetic accepted, archived as no-op)

## Dependencies

- C5 (`cd-stage6-iac-terraform`) — RDS/snapshots/S3/KMS/IAM.
- C10 (`cd-stage6-migration-volume-verification`) — context only: C10 performs volume verification and produces the synthetic-vs-masked decision record that C11 consumes. C11 does not block on C10; it references the decision record (a document).
- C3 (`cd-stage6-db-migrations-staging`) — staging RDS + one-off task pattern.
- Security review (OWASP/PIA) — must precede implementation.
- AWS hitos 7.x (RDS provisioned).
- Verification of `postgresql_anonymizer` availability in RDS (or external masking pipeline).

## Risks

- PII exposure if masking verification fails silently.
- RDS extension unavailable → external pipeline complexity.
- Volume seed data drift between staging and production-like datasets.
- Masking rule regression when schema changes (new columns unmasked by default).

## Decisions

- **Synthetic vs masked:** decision record (criteria: PII risk, refresh need, hosting cost, RDS extension availability). If synthetic accepted → archive C11 as no-op, declare synthetic as single source.
- **Masking tool:** PostgreSQL Anonymizer (recommended) vs Presidio (if code-aware PII needed). `pg_anon` discarded (absorbed).
- **Masking location:** RDS extension (if available) vs external container (if not).
- **Cadence:** weekly default (configurable).
- **Refresh concurrency:** one refresh at a time (advisory lock).
- **Outcome (2026-12-11): synthetic accepted.** Phase 2 (masked copy, `anon`, S3/KMS) is archived as no-op; only the fail-closed `masked-data-verify` gate, the delta spec and the decision record are implemented. Aggregator wiring is not applied (task 7.1), because no masked-copy phase exists.

## skip_specs

No — this change justifies a delta spec (`specs/data-masking-pipeline/spec.md`) because it introduces a new capability with verifiable security requirements (never unmasked prod data). `skip_specs: false`.

## Blocking from day 1 (if implemented)

- Aggregator `stage6-testing-complete` (created in C9) must include `masked-data-verify` as a required dependency (no skips authorized) **if** the change is not archived as no-op.
- Immutable rule: "never real production data without masking" enforced as a gate (fail-closed if masking verification fails).
- PII review/audit must pass before any masked data is used in CI.
