# cd-stage9-acceptance-verification Specification

## Purpose

Gate de verificación del Acceptance record en Stage 9: integridad (SHA-256), disponibilidad (fail-closed),
enlace exacto (commit SHA + digest), vigencia (30 d), completitud, waivers, SoD, rechazo y ruta hotfix.
Verifica el record producido en Stage 7 sin ejecutar ni repetir UAT.

## Requirements

### Requirement: integrity check

The verifier SHALL recompute SHA-256 of every file in the Acceptance record artifact and compare it to the manifest.
A mismatch or missing file SHALL result in FAIL.

#### Scenario: hash mismatch

- **WHEN** a file's recomputed SHA-256 differs from the manifest
- **THEN** verdict is FAIL and the diff is reported

#### Scenario: missing file

- **WHEN** a file listed in the manifest is absent from the artifact
- **THEN** verdict is FAIL

### Requirement: availability check (fail-closed)

If the artifact or its backing run has expired due to retention, the verifier SHALL return FAIL.

#### Scenario: expired artifact

- **WHEN** the artifact is no longer downloadable
- **THEN** verdict is FAIL with reason "artifact expired"

### Requirement: exact link check

The verifier SHALL compare `commit SHA + manifest digest` of the record against the candidate Stage 10 will deploy.
A mismatch SHALL result in FAIL.

#### Scenario: different commit

- **WHEN** the record's commit SHA differs from the deploy candidate's
- **THEN** verdict is FAIL

### Requirement: validity (max age)

A new commit or a different digest SHALL invalidate the record. The record SHALL be no older than
`vars.STAGE9_RECORD_MAX_AGE_DAYS` (default 30). Older → FAIL.

#### Scenario: record too old

- **WHEN** the record age exceeds the configured maximum
- **THEN** verdict is FAIL

### Requirement: completeness

The verifier SHALL require: signed checklist, named approver, acceptance criteria defined before (PRD requirement IDs),
and no pending items. Missing any → FAIL.

#### Scenario: incomplete checklist

- **WHEN** the checklist is unsigned or has pending items
- **THEN** verdict is FAIL

### Requirement: waivers

The verifier SHALL reject any expired waiver in the Stage 7 registry. Expired → FAIL.

#### Scenario: expired waiver

- **WHEN** a waiver in the registry is expired
- **THEN** verdict is FAIL

### Requirement: SoD exception existence

If approver == author, the registered SoD exception (owner, deadline, reason) SHALL exist. Missing → FAIL.

#### Scenario: missing SoD exception

- **WHEN** approver equals author and no SoD exception is registered
- **THEN** verdict is FAIL

### Requirement: rejection blocks

A record with status "rejected" SHALL be retained and SHALL block (verdict FAIL).

#### Scenario: rejected record

- **WHEN** the record status is "rejected"
- **THEN** verdict is FAIL and the record is retained

### Requirement: hotfix path

The gate SHALL NOT be skipped for hotfixes. It runs a reduced checklist (integrity + exact link + completeness + named
emergency approval + waiver registry) and requires post-review within 5 business days.

#### Scenario: hotfix reduced checklist passes

- **WHEN** a hotfix runs the reduced checklist and all checks pass
- **THEN** verdict is PASS and a post-review is scheduled (≤5 business days)

#### Scenario: post-review overdue

- **WHEN** post-review is not completed within 5 business days
- **THEN** the next release is blocked until post-review completes or a time-boxed waiver is granted

### Requirement: output

The verifier SHALL emit a PASS/FAIL verdict plus a reference to the record, consumed by Stage 9 GOVERNANCE
(audit trail consolidation + compliance evidence archive) and registered into `stage9-testing`.

#### Scenario: verdict emitted

- **WHEN** verification completes
- **THEN** a PASS/FAIL verdict and a record reference are emitted
