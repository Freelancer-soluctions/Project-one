# Design

## Context

Este change implementa los 12 gaps P3 diferidos de los tres temas investigados (Coverage Tripwire, PBT, Narrow Integration). Todos son mejoras incrementales sobre infraestructura existente. El usuario ha decidido que no se diferirá más — todo se implementa ahora.

## Goals / Non-Goals

**Goals:**

- Implementar los 12 gaps P3 restantes en un solo change
- Mantener la arquitectura existente (tripwire/gate, floor ratchet, Sonar new-code)
- Evaluar y documentar decisiones (Codecov, Testcontainers Cloud)

**Non-Goals:**

- No cambiar la arquitectura de tripwire/gate
- No migrar a Istanbul provider
- No crear nuevos gaps

## Decisions

### D1: E2E coverage via Playwright

Usar `page.coverage.startJSCoverage()` / `stopJSCoverage()` → `v8-to-istanbul` → lcov merge. Limitación: solo Chromium.

### D2: Codecov evaluation

Evaluar vs. self-hosted. Si self-hosted es suficiente (trend history + sticky comments ya implementados en P2), documentar no-adopción.

### D3: fast-check 5.0 migration

Usar `v5/preUpgrade` codemod (4.11 → preUpgrade → 5.0). Verificar ESM compatibility.

### D4: interruptAfterTimeLimit

Plugin de v5 para abortar async properties que exceden tiempo límite.

### D5: Vitest native PBT

Evaluar cuando 5.2+ sea estable. Adoptar si aporta valor sobre @fast-check/vitest.

### D6: Component prop PBT

Generar props con fast-check + RTL, assert a11y invariants. Limitar numRuns.

### D7: Narrow image cache

Pre-pull images en CI job. Reducir startup time.

### D8: Narrow TIA

Activar cuando suite ≥8 archivos. Usar tia-select.mjs (fail-open).

### D9: Local container reuse

`withReuse()` gated a `!CI`. Solo para DX local.

### D10: Pool limits

Pin `connection_limit=5` en URL de test. Determinismo.

### D11: Multi-container/Redis

Soporte condicional para Redis container. Solo cuando un test lo necesita.

### D12: Testcontainers Cloud

Evaluar y documentar. Likely no-adopción por governance (tokens externos).

## Risks / Trade-offs

- fast-check 5.0 es ESM-only — puede romper imports CJS. Mitigación: codemod.
- E2E coverage solo Chromium. Mitigación: documentar limitación.
- Testcontainers Cloud introduce dependencia externa. Mitigación: evaluar y documentar.

## Migration Plan

1. E2E coverage (L)
2. Codecov evaluation (M)
3. fast-check 5.0 migration (L)
4. interruptAfterTimeLimit (S)
5. Vitest native PBT evaluation (M)
6. Component prop PBT (M)
7. Narrow image cache (S)
8. Narrow TIA (S)
9. Local container reuse (S)
10. Pool limits (S)
11. Multi-container/Redis (M)
12. Testcontainers Cloud evaluation (M)

No DB changes. No breaking changes (except fast-check 5.0 migration).
