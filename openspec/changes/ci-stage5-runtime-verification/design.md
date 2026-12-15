# Design: ci-stage5-runtime-verification

## Context

Este change umbrella consolida las 11 tasks de verificación runtime pendientes de los 6 changes
de Stage 5. No introduce código nuevo — solo captura los pasos de verificación necesarios para
archivar los changes originales.

## Approach

Cada task es una verificación en GitHub (publicar release, verificar tag, verificar gate en PR).
Se ejecutan en orden de dependencia:

1. ci-stage5-publish-gate (gate en PRs + positive E2E)
2. ci-stage5-versioning (dry-run + positive E2E)
3. ci-stage5-candidate-registry (candidate tag verification)
4. ci-stage5-immutable-releases (release de prueba + resurrection protection)
5. Archivar los 6 changes originales

## Dependencies

- Los 6 changes de Stage 5 ya tienen código implementado y testeado.
- El ruleset de tags ya está aplicado en GitHub (ID 29627737).
- "Artifact Complete" ya está en el ruleset de main.
