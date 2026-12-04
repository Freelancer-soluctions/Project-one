# Proposal

## Why

El job `frontend-budgets` (size-limit + Lighthouse) ya está implementado en `ci.yml` (línea 2684) y cableado al agregador `prebuild-quality-complete` (línea 4026). Los budgets están calibrados (240 kB entry, 200 kB Notes chunk, 700 kB total JS; Lighthouse LCP ≤2500, TBT ≤200, byte-weight ≤230 400 B). Este change verifica la implementación con evidencia local y documenta el estado real del enforcement. **Corrección de premisa:** la versión inicial de este proposal afirmaba que faltaba el binding en el ruleset para que el gate fuera real; la verificación demostró que `frontend-budgets` ya bloquea el merge transitivamente vía `Prebuild Quality Complete` → `CI Complete`, único required check del ruleset 21227644 (`docs/CONTEXT-CICD.md` §3.2), por lo que no hay acción out-of-repo pendiente. Quedan como mejoras opcionales el tracking de tendencias (output JSON) y más runs de Lighthouse.

## What Changes

- Verificar que el job `frontend-budgets` cumple los estándares empresariales (SHA-pinned, timeout, permissions mínimas, path-scoped).
- Verificar y documentar la topología de gate (sin binding adicional: `CI Complete` ya es required check y agrega el job).
- Añadir output JSON de size-limit para trend tracking (opcional, fase 2).
- Aumentar `numberOfRuns` de Lighthouse de 1 a 3 (después de recolectar datos de flakiness).
- Actualizar `docs/ci-cd/ci-cd-pipeline-empresarial.md` para reflejar que Item 1 ya está implementado.

## Capabilities

### New Capabilities

(none — este change es de verificación y documentación del job ya implementado)

### Modified Capabilities

(none — no hay cambios de comportamiento del sistema; el job ya es blocking de merge)

## Impact

- Affected docs: `docs/ci-cd/ci-cd-pipeline-empresarial.md` (actualizar estado de Item 1 de "pendiente" a "implementado").
- No cambios de comportamiento en workflows ni código de aplicación; solo se corrigió un comentario obsoleto en el header del job (decía que faltaba el required check).
- Pure verification/documentation change.

## Non-goals

- No reimplementar el job (ya existe y es blocking).
- No cambiar los budgets actuales (calibrados y met).
- No añadir nuevas dependencias.

## Riesgos

- Nulo en enforcement: el gate ya está activo vía `CI Complete` (verificado, no requiere acción).
- Bajo: `numberOfRuns: 1` puede ser flaky; mitigación: aumentar a 3 después de recolectar datos.

## Dependencias

- Depende de `ci-quality-build-time-box` (change de documentación que establece la caja).
- Independiente de otros changes CI/CD.
