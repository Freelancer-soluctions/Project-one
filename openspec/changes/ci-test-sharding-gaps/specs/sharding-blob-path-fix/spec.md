# Spec Delta — sharding-blob-path-fix

## Purpose

Fix the client blob path mismatch with Vitest 5 defaults, ensuring the coverage merge gate reads the correct directory.

## ADDED Requirements

### Requirement: Client blob path SHALL match Vitest 5 defaults or use explicit path

The client test commands SHALL either use Vitest 5's default `.vitest/blob/` path or explicitly set `--outputFile.blob=.vitest-reports/blob.json` (as server does).

#### Scenario: Blob path consistent

- **WHEN** client tests run with `--reporter=blob`
- **THEN** blobs SHALL land in the directory that ci.yml validates and uploads
- **AND** `--merge-reports` SHALL read from the same directory
- **Test:** Integration

### Requirement: Blob path SHALL be verified in CI logs

The fix SHALL be verified against the latest CI run logs before merging.

#### Scenario: CI logs confirm fix

- **WHEN** the fix is deployed
- **THEN** the client coverage merge gate SHALL pass
- **AND** no "vitest blob reports missing" error SHALL appear
- **Test:** Integration
