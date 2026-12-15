# Proposal: ci-stage5-runtime-verification

## Why

Los 6 changes de Stage 5 (ci-stage5-publish-gate, ci-stage5-versioning, ci-stage5-tag-immutability,
ci-stage5-candidate-registry, ci-stage5-immutable-releases, ci-ruleset-config-drift-guard) tienen
tasks de implementación de código completadas y verificadas por tests. Sin embargo, quedan 11 tasks
de verificación runtime que requieren ejecución real en GitHub (publicar releases, verificar tags
en registry, verificar gates en PRs, etc.) y no se pueden validar en un run de PR.

Este change umbrella agrupa todas las tasks pendientes para que los 6 changes originales puedan
archivarse una vez completadas.

## What Changes

- Verificar que el gate `publish` corre en PRs a main y que `artifact-complete` aparece como required check.
- Verificar que semantic-release detecta commits convencionales y calcula versión (dry-run).
- Verificar que el candidate tag se crea con el digest correcto.
- Publicar release de prueba y verificar inmutabilidad de tags (resurrection protection).
- Verificar que la attestation Sigstore se auto-genera.
- Positive E2E: gate pasa → publish → digest verificado → agregadores verdes.

## Capabilities

### New Capabilities

- `stage5-runtime-verification`: Verificación end-to-end de todas las sub-stages de Stage 5.

## Impact

- No cambios de código. Solo verificación runtime en GitHub.
- Depende de: los 6 changes de Stage 5 (ya implementados y testeado).
- Los 6 changes originales se archivan cuando este change se completa.

## Non-goals

- No se implementa código nuevo.
- No se modifican workflows ni scripts existentes.
