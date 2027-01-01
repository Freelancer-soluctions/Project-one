# Design

## Context

El tripwire de coverage tiene un hueco fundamental: sin `coverage.include`, archivos fuente no importados por ningún test no aparecen en el reporte de coverage, así que no pueden bajar el floor. Esto ya está documentado como follow-up en `apps/client/vitest.config.js:58`. Además, los comentarios de ambos configs citan "Vitest 4.1.11" pero el proyecto ya está en Vitest 5.1.2, y la semántica perFile/thresholds que `check-coverage.mjs` asume puede haber cambiado.

## Goals / Non-Goals

**Goals:**

- Agregar `coverage.include` a ambos configs para fijar el universo de reporte
- Absorber el floor drop via excepción auditada en `.coverage-baseline.json`
- Verificar semántica perFile/thresholds en Vitest 5.1.2
- Actualizar comentarios stale de versión
- Agregar assertion en `coverage-floor-guard` para verificar include presence

**Non-Goals:**

- Gaps P2/P3 (mutation × coverage, trend tracking, PR comments, integration thresholds, per-module floors, E2E coverage, Codecov, branch-as-primary)
- No cambiar el proveedor de coverage (v8 → istanbul)
- No modificar la arquitectura de tripwire/gate

## Decisions

### D1: coverage.include glob pattern

**Decisión:** Usar `include: ['src/**/*.{js,ts,jsx,tsx}']` en ambos configs. No se agregan patrones de exclusión adicionales para archivos de test: Vitest hard-appende los patrones de `test.include` a `coverage.exclude` de forma no-sobrescribible (verificado en Vitest 5.1.2 source, cli-api.9v9AxcPO.js:9119-9131). Los patrones de exclusión existentes (node_modules, tests/, _.config.js) se mantienen. El precedent in-repo es `vitest.integration-coverage.config.ts:40-49` que excluye `src/\*\*/_.d.ts`y`src/bin/**`; se decide explícitamente que `src/bin/**` (entry point, 0% típico) entra al universo.

**Alternativas:** (a) `src/**/*` (demasiado amplio, incluye no-code), (b) listar extensiones explícitamente (más preciso). La opción (b) es más segura.

**Razón:** Coincide con el patrón de Vitest docs y evita incluir archivos de config/test en el universo.

### D2: Absorber floor drop via excepción auditada

**Decisión:** Cuando `coverage.include` se agrega, el floor bajará. Absorber el drop via una excepción en `.coverage-baseline.json` con reason, owner y approvedAt (patrón ya usado en 2026-10-09).

**Alternativas:** (a) Bajar el floor manualmente (pierde audit trail), (b) No absorber y fallar CI (bloquea el change). La excepción auditada es el patrón establecido.

**Razón:** Preserva el audit trail y permite ratchet upward después de agregar tests.

### D3: Verificación de semántica Vitest 5

**Decisión:** Ejecutar un test controlado con violaciones per-file dentro de un glob bajo Vitest 5.1.2 y documentar si Vitest evalúa perFile dentro de globs o lo ignora.

**Alternativas:** (a) Confiar en la documentación de Vitest 5 (puede ser imprecisa), (b) Leer el código fuente de Vitest (demasiado costoso). Un test controlado es el enfoque más confiable.

**Razón:** El diseño de `check-coverage.mjs` depende de que Vitest ignore perFile dentro de globs. Si Vitest 5 cambió esto, el guard necesita ajuste.

## Risks / Trade-offs

- [Floor drop significativo] → Medir primero (dry run), luego absorber via excepción. Documentar el magnitude del drop.
- [Vitest 5 semántica cambió] → Si Vitest 5 ahora evalúa perFile dentro de globs, `check-coverage.mjs` podría producir veredictos contradictorios. Mitigación: test controlado antes de modificar.
- [Config comments stale] → Bajo riesgo, solo documentación.

## Migration Plan

1. Ejecutar dry run: agregar `coverage.include` temporalmente y medir el floor drop
2. Actualizar `.coverage-baseline.json` con excepción auditada para el drop
3. Agregar `coverage.include` permanentemente a ambos configs
4. Verificar semántica perFile en Vitest 5.1.2 (test controlado)
5. Actualizar comentarios stale (Vitest 4.1.11 → 5.1.2)
6. Agregar assertion en `coverage-floor-guard` para include presence
7. Validar con `npm run coverage:check` y `openspec validate`

No DB changes. No breaking changes. Config-only + baseline adjustment.

## Open Questions

- ¿Cuánto baja el floor al agregar `coverage.include`? Necesita medición (dry run).
- ¿Vitest 5.1.2 evalúa perFile dentro de globs o lo ignora? Necesita test controlado.
