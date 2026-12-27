# Spec - cd-stage10-deploy-preconditions

## Purpose

cd-stage10-deploy-preconditions implements the corresponding item of the DEPLOY/TESTING box (Stage 10) defined in docs/ci-cd/ci-cd-pipeline-empresarial.md.

## ADDED Requirements

### Requirement: Digest equality

The cd-stage10-deploy-preconditions step SHALL the preconditions job SHALL compare the candidate digest byte-for-byte against the digest recorded in the Stage 9 PASS record and against the digest deployed in staging; any mismatch SHALL fail closed.

- The preconditions job SHALL compare the candidate digest byte-for-byte against the digest recorded in the Stage 9 PASS record and against the digest deployed in staging; any mismatch SHALL fail closed.

#### Scenario: Digest equality

- WHEN digests differ THEN the job fails (fail-closed).

### Requirement: Attestation verify

The cd-stage10-deploy-preconditions step SHALL the preconditions job SHALL run gh attestation verify against the candidate digest and fail closed if identity/issuer does not match the build workflow.

- The preconditions job SHALL run gh attestation verify against the candidate digest and fail closed if identity/issuer does not match the build workflow.

#### Scenario: Attestation verify

- WHEN attestation verify fails THEN the job fails (fail-closed).

### Requirement: Stage 9 record vigente

The cd-stage10-deploy-preconditions step SHALL the preconditions job SHALL require a PASS record for Stage 9 that is vigente (matching commit SHA + digest, within max age) for the candidate.

- The preconditions job SHALL require a PASS record for Stage 9 that is vigente (matching commit SHA + digest, within max age) for the candidate.

#### Scenario: Stage 9 record vigente

- WHEN the record is expired or for another digest THEN the job fails (fail-closed).

### Requirement: OIDC trust sub probe

The cd-stage10-deploy-preconditions step SHALL the production OIDC role SHALL be created only after a probe job captures the real sub (including immutable owner/repo IDs for repos created after 2026-07-15); aud SHALL equal sts.amazonaws.com.

- The production OIDC role SHALL be created only after a probe job captures the real sub (including immutable owner/repo IDs for repos created after 2026-07-15); aud SHALL equal sts.amazonaws.com.

#### Scenario: OIDC trust sub probe

- WHEN the trust sub is not validated by a probe job THEN the apply role is not assumed.

### Requirement: Plan/apply creds separation

The cd-stage10-deploy-preconditions step SHALL plan (read-only) and apply (mutation) SHALL use distinct roles; the apply role SHALL only be assumed after the Stage 9 gate.

- Plan (read-only) and apply (mutation) SHALL use distinct roles; the apply role SHALL only be assumed after the Stage 9 gate.

#### Scenario: Plan/apply creds separation

- WHEN a single role is used for both THEN the job fails (fail-closed).

### Requirement: Concurrency

The cd-stage10-deploy-preconditions step SHALL production deploy SHALL use concurrency group deploy-production with cancel-in-progress: false; queue:single by default (the new run brings its own Stage 9 record) or queue:max to preserve pending runs.

- Production deploy SHALL use concurrency group deploy-production with cancel-in-progress: false; queue:single by default (the new run brings its own Stage 9 record) or queue:max to preserve pending runs.

#### Scenario: Concurrency

- WHEN two deploys overlap THEN the second is queued, never cancelling the active one.
