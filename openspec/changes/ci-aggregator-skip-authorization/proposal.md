# Proposal

## Why

Los aggregators de CI (`prebuild-quality-complete`, `prebuild-security-complete`, `postbuild-tests-complete`, `postbuild-analysis-complete`, `ci-complete`, `build-complete`, `build-substage-complete`, `build-security-complete`) fallan cuando un job se salta o falla, incluso cuando el skip es legítimo (path-scoping, event-scoping, pre-condición inválida). Esto bloquea el merge de PRs porque los aggregators son required checks del ruleset 21227644.

Además, 3 aggregators (`postbuild-tests-complete`, `postbuild-analysis-complete`, `ci-complete`) ejecutan `node scripts/ci/stage-aggregator-verdict.mjs` sin un paso `actions/checkout`, causando `MODULE_NOT_FOUND` en cada run desde `a0dbec14` (2026-12-05). Esto hace que CI esté permanentemente rojo.

## What Changes

### Fix 1: Checkout faltante en 3 aggregators (CRITICAL)

- Agregar `actions/checkout` a `postbuild-tests-complete`, `postbuild-analysis-complete` y `ci-complete` en `.github/workflows/ci.yml`.
- Sin este fix, los 3 aggregators fallan con `MODULE_NOT_FOUND` en cada run.

### Fix 2: Autorizar skips en aggregators

- **Security aggregator** (`prebuild-security-complete`): Agregar `"lockfile-audit": false` al objeto `changes` en el step de detección de scope, para que el skip de `lockfile-audit` esté autorizado cuando el job se salta.
- **Quality aggregator** (`prebuild-quality-complete`): Agregar `DISABLED_JOBS` set en `quality-aggregator-verdict.mjs` con `api-breaking-changes` para autorizar su skip cuando el base spec es inválido.
- **Stage aggregator** (`stage-aggregator-verdict.mjs`): Agregar `'workflow_dispatch'` a los eventos autorizados para `attest` en `EVENT_SCOPED_SKIPS['build-security']`.

### Fix 3: Re-scopear lockfile-audit

- Cambiar `if: false` a `if: github.event_name == 'pull_request' && (needs.repo-discovery.outputs.manifests == 'true' || needs.repo-discovery.outputs.lockfile == 'true')` para que el job solo corra cuando hay cambios de manifest/lockfile, y su skip esté autorizado por el aggregator.

### Fix 4: Invalid base spec detection (ya implementado en d103eb78)

- Verificar que el step "Resolve base spec availability" en `api-breaking-changes` detecta Error refs inválidos en el base spec y establece `exists=false`, haciendo que el paso oasdiff se omita y el job reporte success.

### Fix 5: CI_MINIMAL mode

- En `build-complete` (ci.yml), autorizar el skip de `client-build`/`server-build` cuando `CI_MINIMAL=true`.

### Fix 6: Test de wiring de checkout

- Agregar un test en `scripts/ci/` que verifique que todo job con `run: node scripts/ci/...` declare `actions/checkout`.

### Fix 7: Documentación

- Actualizar `docs/CONTEXT-CICD.md` y `docs/ci-cd/ci-cd-pipeline-empresarial.md` para reflejar los cambios.

## Capabilities

### New Capabilities

- `ci-aggregator-skip-authorization`: Autorización de skips en aggregators de CI, incluyendo checkout faltante, re-scopeo de lockfile-audit, y tolerancia de base spec inválido.

### Modified Capabilities

- `quality-gate-aggregator-strict`: Agregar `DISABLED_JOBS` para tolerar skips de jobs con pre-condiciones inválidas.
- `ci-prebuild-substage-structure`: Agregar checkout requirement a aggregators.
- `sca-lockfile-compliance`: Re-scopear lockfile-audit de `cada pull_request` a `PRs con cambios de manifest/lockfile`.
- `api-breaking-changes-gate`: Autorizar skip cuando base spec es inválido para oasdiff.

## Impact

- `.github/workflows/ci.yml`: Agregar checkout a 3 aggregators, modificar `if` de lockfile-audit, modificar base spec check de api-breaking-changes.
- `scripts/ci/quality-aggregator-verdict.mjs`: Agregar `DISABLED_JOBS` set.
- `scripts/ci/stage-aggregator-verdict.mjs`: Agregar `'workflow_dispatch'` a EVENT_SCOPED_SKIPS.
- `scripts/ci/`: Nuevo test de wiring de checkout.
- `docs/CONTEXT-CICD.md`: Actualizar estado de lockfile-audit, api-breaking-changes, y checkout de aggregators.
- `docs/ci-cd/ci-cd-pipeline-empresarial.md`: Actualizar descripción de aggregators y skip authorization.

## Non-goals

- No se modifican jobs de negocio (solo CI/CD).
- No se cambian las reglas de branch protection.
- No se desactivan gates de seguridad (lockfile-audit sigue corriendo en PRs con cambios de manifest).

## Riesgos

- Agregar checkout a aggregators aumenta el tiempo de ejecución (~5s por aggregator).
- Autorizar skips podría enmascarar fallos reales si no se hace correctamente.
- El fix de api-breaking-changes es un workaround para el chicken-and-egg del base spec; se resolverá definitivamente al mergear.

## Dependencias

- Depende de que el fix de openapi.yaml (Error refs) esté en main para que api-breaking-changes funcione en futuros PRs.
- No bloquea otros changes.

## Referencias

- docs/application-context.md
- docs/CONTEXT-CICD.md §Stage 4
- openspec/specs/quality-gate-aggregator-strict/spec.md
- openspec/specs/ci-prebuild-substage-structure/spec.md
