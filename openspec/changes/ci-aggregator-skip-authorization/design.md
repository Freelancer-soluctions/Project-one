# Design

## ADR: Checkout faltante en aggregators

### Contexto

Los aggregators `postbuild-tests-complete`, `postbuild-analysis-complete` y `ci-complete` ejecutan `node scripts/ci/stage-aggregator-verdict.mjs` sin `actions/checkout`. El script no existe en el runner → `MODULE_NOT_FOUND` → aggregator falla → CI rojo en cada run desde `a0dbec14` (2026-12-05).

### Decisión

Agregar `actions/checkout@fbc6f3992d24b796d5a048ff273f7fcc4a7b6c09` con `persist-credentials: false` a los 3 jobs, copiando el patrón de `prebuild-quality-complete` (línea 4306).

### Consecuencias

- +5s de ejecución por aggregator (checkout)
- Previene `MODULE_NOT_FOUND` permanentemente
- El test de wiring (Fix 6) previene regresiones

## ADR: Autorización de skips

### Contexto

Los aggregators fallan cuando un job se salta y el skip no está autorizado. Esto bloquea el merge porque los aggregators son required checks.

### Decisión

1. **Security aggregator**: El skip de `lockfile-audit` se autoriza dinámicamente vía `$lockfile` en el jq inline (no `"lockfile-audit": false`), porque el job corre condicionalmente en PRs de dependencias.
2. **Quality aggregator**: Agregar `DISABLED_JOBS` set en `quality-aggregator-verdict.mjs` con `api-breaking-changes`, para autorizar su skip cuando el base spec es inválido.
3. **Stage aggregator**: Agregar `'workflow_dispatch'` a `EVENT_SCOPED_SKIPS['build-security'].attest` para autorizar el skip en runs manuales.

### Consecuencias

- Los skips autorizados no fallan el aggregator
- Los jobs siguen corriendo como standalone checks (no se desactivan)
- El merge se desbloquea cuando los root-causes se corrigen

## ADR: Re-scopeo de lockfile-audit

### Contexto

`lockfile-audit` tenía `if: false` (desactivado), pero el aggregator solo autoriza el skip cuando no hay cambios de manifest. En PRs de dependencias, el skip no está autorizado → aggregator falla.

### Decisión

Cambiar `if: false` a `if: github.event_name == 'pull_request' && (needs.repo-discovery.outputs.manifests == 'true' || needs.repo-discovery.outputs.lockfile == 'true')`. Esto hace que el job solo corra cuando hay cambios de manifest/lockfile, y su skip esté autorizado por el aggregator.

### Contexto adicional: por qué se desactivó (commit d103eb78)

El commit `d103eb78` (2026-12-08) desactivó `lockfile-audit` con `if: false` como fix de emergencia. La causa probable fue que el job fallaba en PRs (npm audit findings o errores de registry). Al desactivarlo, el job se saltaba, pero el skip no estaba autorizado en el security aggregator (porque `lockfile-audit` no estaba en el mapping de `changes`), causando que `prebuild-security-complete` fallara en PRs con cambios de manifest.

### Consecuencias

- El job corre en PRs de dependencias (como debería)
- El job se salta en PRs sin cambios de dependencias (skip autorizado)
- El aggregator no falla en ningún caso
- Si el job falla (npm audit), el aggregator falla (correcto: es un gate de seguridad)

## ADR: CI_MINIMAL mode

### Contexto

En modo `CI_MINIMAL=true`, los prebuild aggregators se saltan. `client-build`/`server-build` dependen de los prebuild gates, así que también se saltan. Pero `build-complete` no autoriza este skip.

### Decisión

Autorizar el skip de `client-build`/`server-build` en `build-complete` cuando `CI_MINIMAL=true`, agregando la condición al jq inline.

### Consecuencias

- El modo minimal funciona sin bloquear el merge
- Latente hoy (CI_MINIMAL=false), pero se previene el problema futuro

## ADR: Test de wiring de checkout

### Contexto

El checkout faltante en 3 aggregators pasó desapercibido porque no hay test que verifique el wiring de workflows.

### Decisión

Agregar un test en `scripts/ci/` que verifique que todo job que ejecuta `node scripts/ci/*.mjs` declare `actions/checkout`.

### Consecuencias

- Previene regresiones del checkout faltante
- Se ejecuta en `npm run test:scripts`

## Threat model (N/A — CI/infra)

- Sin auth ni datos sensibles; solo tooling de CI.
- Fail-closed: `inScope()` retorna `true` para output ausente (no se autoriza skip por defecto).
- Event-scoped skips requieren `event !== ''` (no se autorizan en vacío).

## Migración / Rollback

- Revertir el commit restaura el workflow anterior.
- Rollback parcial: eliminar el checkout de los aggregators o revertir el re-scope de lockfile-audit.
