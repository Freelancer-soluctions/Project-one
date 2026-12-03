# Proposal

## Why

No existe un agregador estricto para el Stage 3 (BUILD) que bloquee el Stage 4 si algún control de seguridad de build falla. El job `build-complete` (L4145) solo cubre compile jobs, no los de seguridad. Sin `build-security-complete`, un fallo en el escaneo de imagen o en la validación de SBOM no bloquea la promoción al Stage 4.

## What Changes

- Crear un job `build-security-complete` (`Build Security Complete`) en `build.yml` como agregador estricto (fail on `failure`/`cancelled`/`skipped` no autorizado) de los controles de seguridad de build (`image` + `trivy`).
- Extender `scripts/ci/stage-aggregator-verdict.mjs` con el modo `build-security` (skip autorizado: `trivy` solo en PR) y tests.
- **Corrección de alcance**: cablearlo a `build-complete.needs` es imposible (`needs` no cruza workflows). El enforcement se hace bindeando `Build Security Complete` como required check independiente del ruleset 21227644 (task 1.4).
- El agregador es **blocking desde día uno** una vez bindeado; hasta entonces se reporta como check (sin fase advisory en el veredicto).

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

(none)

## Impact

- Affected code: `.github/workflows/build.yml` (nuevo job `build-security-complete`), `scripts/ci/stage-aggregator-verdict.mjs` + su test (modo `build-security`), `docs/CONTEXT-CICD.md` §29.6 + §3.2/tablas de agregadores.
- No API, schema ni código de aplicación. Cambio de CI/CD puramente.

## Non-goals

- No se modifica `prebuild-security-complete` (agregador pre-build en `ci.yml`, ya existente).
- No se añaden nuevos controles de seguridad (solo se agrega el agregador).

## Riesgos

- Bajo: el agregador puede bloquear el pipeline si un control falla. Es el comportamiento deseado.
- Medio (deuda explícita): sin el binding al ruleset (task 1.4) el check **no bloquea** — se reporta. No se puede cerrar sin un run real y confirmación del owner.

## Dependencias

- Ninguna. Change independiente. Requiere que los controles de seguridad de build ya existan (Trivy, SBOM, evidencia, malware: implementados en `ci-build-*`).
- Task 1.4 (binding al ruleset) requiere acceso de admin al repo y un workflow run previo.
