# cd-stage9-performance-verification Specification

## Purpose

Gate de verificación del record de performance en Stage 9: integridad (SHA-256), disponibilidad (fail-closed),
enlace exacto (digest+commit), soak reciente, baseline no aflojado, veredicto. Verifica el record producido en
Stage 8 sin ejecutar ni repetir las pruebas de performance.

## Requirements

### Requirement: integrity check

The verifier SHALL recompute SHA-256 of every file in the perf-run-record and compare it to the run record.
A mismatch or missing file SHALL result in FAIL.

#### Scenario: hash mismatch

- **WHEN** a file's recomputed SHA-256 differs from the run record
- **THEN** verdict is FAIL and the diff is reported

#### Scenario: missing file

- **WHEN** a file listed in the run record is absent from the artifact
- **THEN** verdict is FAIL

### Requirement: availability check (fail-closed)

If the artifact or its backing run has expired due to retention, the verifier SHALL return FAIL.

#### Scenario: expired artifact

- **WHEN** the artifact is no longer downloadable
- **THEN** verdict is FAIL with reason "artifact expired"

### Requirement: exact link check

The verifier SHALL compare `digest + commit` of the run record against the candidate Stage 10 will deploy.
A mismatch SHALL result in FAIL.

#### Scenario: different commit

- **WHEN** the run record's commit differs from the deploy candidate's
- **THEN** verdict is FAIL

### Requirement: soak recency check

The verifier SHALL take the last successful soak run from its run record (requires `actions:read` token). If the soak
is not recent (same version line) → FAIL.

#### Scenario: soak too old

- **WHEN** the last successful soak is not from the same version line
- **THEN** verdict is FAIL

### Requirement: baseline check

The verifier SHALL compare `baseline.json` from the run record against the one in `main`. If loosened → FAIL.

#### Scenario: baseline loosened

- **WHEN** baseline.json in the run record is looser than the one in main
- **THEN** verdict is FAIL

### Requirement: verdict check

The verifier SHALL fail if `perf-verdict.json` reports FAIL in load/spike/unexpected-429. WARN-ONLY is respected
according to the configured mode.

#### Scenario: perf verdict FAIL

- **WHEN** perf-verdict.json reports FAIL in any blocking section
- **THEN** verdict is FAIL

### Requirement: output

The verifier SHALL emit a PASS/FAIL verdict plus a reference to the record, consumed by Stage 9 GOVERNANCE
(audit trail consolidation + compliance evidence archive) and registered into `stage9-performance`.

#### Scenario: verdict emitted

- **WHEN** verification completes
- **THEN** a PASS/FAIL verdict and a record reference are emitted
