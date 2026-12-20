# Proposal

## Why

Container registry cleanup: delete old, non-referenced digests + attestation bundles. NO borrar "untagged" a ciegas (incluyen manifests por plataforma y attestation bundle). Borrar solo digests completos fuera de retención + su attestation. Probar en paquete de prueba antes de activar. Tope por corrida. Restauración posible 30 días.

## What Changes

- Delete old, non-referenced digests (complete digests only, with attestation).
- Protect: deployed (staging/prod), previous prod digest (rollback gate), digests linked to releases within retention.
- Dry-run first; tope por corrida; test on throwaway package.

## Capabilities

### New Capabilities

- `ci-stage11-registry-cleanup`: Container registry cleanup (Stage 11).

### Modified Capabilities

- (none)

## Impact

- Affected workflows: scheduled cleanup job.
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md §23.3.

## Non-goals

- Deleting "untagged" blindly.

## Riesgos

- Accidental deletion of needed digests.
- Registry API rate limits.

## Dependencias

- `ci-stage11-digest-rescan-daily`
- `cd-stage10-immutable-release`

## Veredicto blocking/advisory

- **BLOCKING**: but must ship with dry-run + protected-digest guard.
