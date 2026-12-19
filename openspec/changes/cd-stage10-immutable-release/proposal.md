# cd-stage10-immutable-release

## Why

Implementa el item correspondiente del box GOVERNANCE (Stage 10 post-merge) definido en docs/ci-cd/ci-cd-pipeline-empresarial.md §14.11 y el diagrama §23.3. Release inmutable: publicar DESPUES del smoke PASS. Flujo: gh release create --draft -> adjuntar assets (notas de version, SBOM, manifiesto) -> publicar. Precondicion (Stage 5): semantic-release NO publica el release antes de aprobar (configurar draftRelease: true en @semantic-release/github). Despues de publicar: gh release verify TAG y gh release verify-asset -> resultado al record. Reglas: assets no se corrigen (nueva version); titulo y notas si pueden editarse; tag usado y borrado no se reutiliza.

## What Changes

- Release inmutable: publicar DESPUES del smoke PASS. Flujo: gh release create --draft -> adjuntar assets (notas de version, SBOM, manifiesto) -> publicar. Precondicion (Stage 5): semantic-release NO publica el release antes de aprobar (configurar draftRelease: true en @semantic-release/github). Despues de publicar: gh release verify TAG y gh release verify-asset -> resultado al record. Reglas: assets no se corrigen (nueva version); titulo y notas si pueden editarse; tag usado y borrado no se reutiliza.

## Capabilities

- New: cd-stage10-immutable-release

## Impact

- Affected workflows: .github/workflows/deploy.yml (Stage 10 GOVERNANCE)
- Affected scripts: scripts/ci/
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md, docs/traceability/cd-stage10-immutable-release.md
- Affected files: release.config.mjs (Stage 5, @semantic-release/github draftRelease: true)
- Affected specs: openspec/specs/ (new capability)

## Consumidores

- Ninguno (terminal del flujo GOVERNANCE).

## Dependencias

- cd-stage10-deployment-event-record
- cd-stage10-production-smoke
- cd-stage10-deploy-aggregator-topology

## Non-goals

- No calcula ni exporta DORA (Stage 11).
- No audit trail export / SBOM archival inmutable (Stage 11).
- No License Compliance final gate (movido a Stage 9).
- No FOSSA ni ServiceNow/Jira (sin presupuesto).

## Riesgos

- Opcion de borrador en semantic-release depende de la version usada (verificado: draftRelease: true existe).
- Attestation del release en repo privado no verificado.

## Veredicto blocking/advisory

- Bloqueante
