# Design - cd-stage10-immutable-release

## Decisiones

- D1: El release se publica solo tras smoke PASS (gate de release).
- D2: Flujo: gh release create --draft -> adjuntar assets (notas, SBOM, manifiesto) -> publicar (gh release edit --draft=false o publish).
- D3: Stage 5 (semantic-release) SHALL configurarse con draftRelease: true en @semantic-release/github para no publicar antes de aprobar; Stage 10 publica el borrador.
- D4: Despues de publicar: gh release verify TAG y gh release verify-asset TAG ARCHIVO -> resultado a artifact de Stage 9/11 (el record ya esta escrito; no se reabre).
- D5: Assets inmutables: no se corrigen (nueva version); titulo y notas si pueden editarse.
- D6: Tag quemado: un tag usado y borrado no se reutiliza.
- D7: Procedencia del release attestation solo si repo publico o Enterprise Cloud (sin verificar para privado).

## ADR/RFC

- ADR: cd-stage10-immutable-release implementa item del box GOVERNANCE Stage 10 (§14.11).

## Threat model

- Audit trail inmutable; procedencia condicional segun visibilidad del repo; sin bypass.

## Agregador

- Registrado en stage10-deploy-\* aggregator (dueño: cd-stage10-deploy-aggregator-topology). Membership en stage10-deploy-governance (dueño: cd-stage10-deploy-aggregator-topology). Enganche via topology, no directo.

## Archivos afectados

- .github/workflows/deploy.yml
- scripts/ci/
- docs/ci-cd/ci-cd-pipeline-empresarial.md
- docs/traceability/cd-stage10-immutable-release.md
- release.config.mjs (Stage 5, draftRelease: true)

## Review findings

- Creado tras investigacion del box GOVERNANCE (Stage 10) por @researcher.

## Veredicto

- **Bloqueante**.
