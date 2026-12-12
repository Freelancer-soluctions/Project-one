# Proposal: ci-stage5-immutable-releases

## Why

GitHub lanzó **Immutable Releases** (GA 2025-10-28, disponible en plan Free). Esta feature nativa bloquea el tag de una release publicada (no se puede mover ni borrar mientras la release exista), auto-genera una attestation Sigstore del release, y protege contra resurrection attacks (el nombre del tag nunca se reutiliza, incluso si el repo se recrea). Ningún OpenSpec change actual la cubre, y el `design.md` de `ci-stage5-tag-immutability` la mischaracteriza ("solo para git tags vía rulesets").

Esto es un "free win" día 1: una capa adicional de inmutabilidad que complementa el ruleset de tags, sin costo ni complejidad de implementación.

## What Changes

- Habilitar Immutable Releases vía REST API: `PUT /repos/{owner}/{repo}/immutable-releases` (o toggle en Settings).
- Añadir assertion en un check de CI/governance: fail o warn si Immutable Releases está deshabilitado.
- Corregir `design.md` de `ci-stage5-tag-immutability` (línea 5: "solo para git tags vía rulesets" → es una feature separada con su propia API).
- Corregir `ci-cd-pipeline-empresarial.md` §Immutable Releases (línea ~5279: "no se puede modificar el artifact" → undersells: tag lock + attestation + resurrection protection).
- Documentar que releases existentes permanecen mutables a menos que se republiquen; deshabilitar después no desbloquea tags viejos.

## Capabilities

### New Capabilities

- `stage5-immutable-releases`: Habilitación y verificación de GitHub Immutable Releases como capa adicional de inmutabilidad.

### Modified Capabilities

- `ci-stage5-tag-immutability`: Corregir mischaracterización de Immutable Releases en design.md.

## Impact

- Affected code: GitHub repo settings (via REST API o Settings UI), `docs/CONTEXT-CICD.md` §29, `docs/ci-cd/ci-cd-pipeline-empresarial.md`.
- No cambios en workflows ni scripts (la assertion puede añadirse a un check existente o a un nuevo check ligero).
- No API, schema ni código de aplicación. Cambio de gobernanza puramente.
- Dependencias: ninguna (paralelo con `ci-stage5-tag-immutability`).

## Non-goals

- No se migra a un registry con inmutabilidad nativa (GitLab, Artifactory).
- No se cambia el escaneo ni el SBOM.
- No se implementa candidate-registry (change separado).
