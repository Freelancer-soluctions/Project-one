# cd-stage9-evidence-archive Specification

## Purpose

TBD - created by archiving change cd-stage9-evidence-archive. Update Purpose after archive.

## Requirements

### Requirement: Durable compliance evidence archive before artifact expiry (90 d)

Stage 9 MUST copy durably (before the 90-day artifact expiry) the Stage 7 evidence + manifest + Stage 8 summaries, verifying SHA-256 hashes against the manifest.

#### Scenario: Hash mismatch -> fail

- WHEN a copied file SHA-256 does not match the manifest
- THEN the gate fails (fail-closed).

#### Scenario: Archive before expiry

- WHEN the archive job runs
- THEN all evidence is copied and hashes verified before artifact expiry.
