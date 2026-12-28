# cd-stage10-immutable-release Specification

## Purpose

cd-stage10-immutable-release implements the corresponding item of the GOVERNANCE box (Stage 10 post-merge) defined in docs/ci-cd/ci-cd-pipeline-empresarial.md §14.11.

## Requirements

### Requirement: cd-stage10-immutable-release

The cd-stage10-immutable-release step SHALL implement: Release inmutable: publicar DESPUES del smoke PASS. Flujo: gh release create --draft -> adjuntar assets (notas de version, SBOM, manifiesto) -> publicar. Precondicion (Stage 5): semantic-release NO publica el release antes de aprobar (configurar draftRelease: true en @semantic-release/github). Despues de publicar: gh release verify TAG y gh release verify-asset -> resultado al record. Reglas: assets no se corrigen (nueva version); titulo y notas si pueden editarse; tag usado y borrado no se reutiliza.

#### Scenario: Smoke PASS

- WHEN Smoke PASS
- THEN release creado como borrador, assets adjuntos, publicado.

#### Scenario: Smoke FAIL

- WHEN Smoke FAIL
- THEN no se publica el release.

#### Scenario: verify falla

- WHEN verify falla
- THEN resultado al record; release no marcado como verificado.

#### Scenario: Intento de corregir asset

- WHEN Intento de corregir asset
- THEN rechazado; nueva version requerida.
