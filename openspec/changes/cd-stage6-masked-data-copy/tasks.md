# Change: cd-stage6-masked-data-copy

## Tasks

### 1. Decision record

- [ ] 1.1 Record synthetic vs masked decision (criteria: PII risk, refresh need, hosting cost, RDS extension availability).
- [ ] 1.2 If synthetic accepted: declare synthetic as single source, archive C11 as no-op, close the gap "quién refresca" (document in `docs/ci-cd/stage-6-deploy-staging-adjusted.md`).
- [ ] 1.3 If masked accepted: proceed to phase 2 tasks below.
- [ ] 1.4 Document decision rationale in proposal.md.

### 2. Verify RDS extension availability (conditional)

- [ ] 2.1 Verify `postgresql_anonymizer` availability in RDS allowed extensions list.
- [ ] 2.2 If not available: design external masking pipeline (dump → ephemeral container with `anon` → restore in staging/volume DB).
- [ ] 2.3 Document the masking location decision.

### 3. PII review/audit (Phase 0 gate — BEFORE implementation)

- [ ] 3.1 PII column inventory + data dictionary: identify which columns/tables contain PII.
- [ ] 3.2 Map masking rules to business rules (RN-xxx) for traceability.
- [ ] 3.3 Security review (OWASP/PIA) sign-off before any implementation proceeds.
- [ ] 3.4 If PII review fails: stop; do not implement masking pipeline.

### 4. PostgreSQL Anonymizer pipeline (conditional, only if masked accepted AND PII review passed)

- [ ] 4.1 Verify `anon` version ≥2.3 in the external container image (pinned digest).
- [ ] 4.2 Scan container image with Trivy (no CRITICAL/HIGH).
- [ ] 4.3 Install/configure `anon` extension (or external container).
- [ ] 4.4 Define masking rules per column/role (declarative, referencing PII inventory from task 3.1).
- [ ] 4.5 Implement Replica Masking (≥2.3, logical replication → refreshable masked clone) OR `pg_dump_anon` for static dumps.
- [ ] 4.6 Implement refresh cadence (weekly default, configurable).
- [ ] 4.7 Implement refresh concurrency: one refresh at a time (advisory lock).
- [ ] 4.8 Implement storage (S3 with SSE-KMS, versioning, public-access block, bucket policy, IAM least-privilege, CloudTrail audit, retention).
- [ ] 4.9 Implement rollback: revert to last known-good masked snapshot / synthetic seed; alerting; runbook.

### 5. Fail-closed enforcement

- [ ] 5.1 Create `scripts/ci/masked-data-verify.mjs` (testable module) that samples the masked copy for unmasked PII and exits non-zero on detection.
- [ ] 5.2 Create `scripts/ci/masked-data-verify.test.mjs` with unit tests (mock DB, verify detection, verify fail-closed).
- [ ] 5.3 Ensure script outputs structured JSON report + exit code (0 = pass, 1 = fail).

### 6. Delta spec

- [ ] 6.1 Create `specs/data-masking-pipeline/spec.md` with ADDED requirements: never unmasked prod data, masking rules, refresh cadence, storage, PII review.
- [ ] 6.2 Include scenarios: masked copy refreshable, masking verification fails → gate blocks, no real prod data without masking.

### 7. Aggregator wiring (blocking from day 1, if implemented)

- [ ] 7.1 Wire `masked-data-verify` into `stage6-testing-complete` aggregator (no skips authorized).
- [ ] 7.2 Bind to ruleset 21227644 as required check (manual owner action, out-of-repo).

### 8. Cross-reference C10

- [ ] 8.1 Declare C11's decision record as single source of truth for synthetic-vs-masked decision.
- [ ] 8.2 Update C10 to consume C11's decision record (cross-reference in both changes).

### 9. Documentation + verification

- [ ] 9.1 Document "quién genera y refresca" in `docs/ci-cd/stage-6-deploy-staging-adjusted.md`.
- [ ] 9.2 Document cadence, storage, PII review in `docs/ci-cd/stage-6-db-migrations.md`.
- [ ] 9.3 Update TESTING box comment in `docs/ci-cd/ci-cd-pipeline-empresarial.md` to reference C11's decision record.
- [ ] 9.4 Run `openspec validate cd-stage6-masked-data-copy --strict` and confirm no errors.
- [ ] 9.5 If archived as no-op: document synthetic as single source in `docs/ci-cd/stage-6-deploy-staging-adjusted.md`.
