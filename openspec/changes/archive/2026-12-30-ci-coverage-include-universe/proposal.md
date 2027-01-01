# Proposal

## Why

El tripwire de coverage tiene un hueco fundamental: en Vitest 4/5, la propiedad `coverage.all` fue eliminada, y el universo de reporte es "archivos cargados durante el run" **más** archivos que coinciden con `coverage.include`. Ninguno de los dos configs (`apps/server/vitest.config.ts`, `apps/client/vitest.config.js`) define `coverage.include` (solo `exclude`). Resultado: un archivo fuente nuevo que ningún test importa **no aparece en `coverage-summary.json`** — no puede bajar el floor. El invariante central del tripwire ("un módulo nuevo sin tests es un fallo visible") está roto exactamente para el código que más tememos regresar. El propio config del client documenta este follow-up (`apps/client/vitest.config.js:58`: "Follow-up: estabilizar el universo con `coverage.include`").

Además, los comentarios de ambos configs citan "Vitest 4.1.11" pero el proyecto ya está en Vitest 5.1.2. Vitest 5 introdujo cambios en la semántica de thresholds (perFile como objeto, include/exclude fixes, negation globs). La semántica perFile/thresholds que nuestro `check-coverage.mjs` asume puede haber cambiado, y no hay verificación registrada. Si Vitest 5 y nuestro guard discrepan, el veredicto de coverage se vuelve contradictorio.

## What Changes

- **Agregar `coverage.include` a ambos configs** (server y client) para fijar el universo de reporte. Archivos no importados por ningún test contarán como 0% y podrán bajar el floor.
- **Absorber el drop del floor** mediante el trail de excepciones existente (`.coverage-baseline.json` exceptions) con razón documentada, owner y fecha.
- **Verificar semántica perFile/thresholds en Vitest 5.1.2** ejecutando un test controlado y documentando el resultado.
- **Actualizar comentarios stale** ("Vitest 4.1.11" → "Vitest 5.1.2") en ambos configs.
- **Agregar assertion en `coverage-floor-guard`** que verifique la presencia de `coverage.include` en ambos configs.

## Capabilities

### New Capabilities

- `ci-coverage-include`: universo de coverage estabilizado con `coverage.include` en ambos workspaces.
- `ci-coverage-vitest5-semantics`: verificación de semántica perFile/thresholds en Vitest 5.1.2.

### Modified Capabilities

_(ninguna)_

## Impact

- `apps/server/vitest.config.ts` — agregar `coverage.include`, actualizar comentario de versión
- `apps/client/vitest.config.js` — agregar `coverage.include`, actualizar comentario de versión
- `.coverage-baseline.json` — absorber floor drop via excepción auditada
- `.github/workflows/ci.yml` — agregar assertion en `coverage-floor-guard`
- `scripts/ci/check-coverage.mjs` — posiblemente ajustar si Vitest 5 cambió semántica

## Non-goals

- NO implementar gaps P2/P3 (mutation × coverage, trend tracking, PR comments, integration thresholds, per-module floors, E2E coverage, Codecov, branch-as-primary).
- NO cambiar el proveedor de coverage (v8 → istanbul).
- NO modificar la arquitectura de tripwire/gate (floor ratchet + Sonar new-code).

## Riesgos

- Agregar `coverage.include` bajará el floor inmediatamente (archivos 0% entran al reporte). Mitigación: absorber via excepción auditada en `.coverage-baseline.json` (patrón ya usado en 2026-10-09).
- Vitest 5 puede haber cambiado la semántica de perFile/thresholds. Mitigación: verificación controlada antes de modificar configs.
- El floor drop puede ser significativo si hay muchos archivos sin tests. Mitigación: medir primero, luego absorber.

## Dependencias

- Ninguna (change independiente, no depende de otros changes activos).
- `coverage-tripwire-ratchet` (archivado) — infraestructura base de ratchet.
- `coverage-tripwire-phase3-gates` (archivado) — gates de CI.
