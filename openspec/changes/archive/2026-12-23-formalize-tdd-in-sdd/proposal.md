# Proposal

## Why

El flujo SDD (Specification-Driven Development) del proyecto define 6 fases (Exploration → Spec → Review → Implementation → Verification → Archive) pero **no formaliza la integración con TDD**. Los skills del proyecto (`sdd-workflow`, `implementation-protocol`, `review-spec`, `review-code`) no mencionan explícitamente cómo derivar tests de los scenarios de la spec ni el ciclo RED-GREEN-REFACTOR por tarea. Esto deja la integración SDD↔TDD implícita y dependiente del auto-invoke del skill `test-driven-development`, lo que reduce la trazabilidad spec↔test y la calidad de los cambios implementados por agentes AI.

La investigación (Badri 2026, Gojayev 2025, SWE-bench Verified) demuestra que cuando la regla de test-first está escrita en AGENTS.md/prompts, los agentes la obedecen en 97-99% de las corridas, con resolución equivalente y +11% de costo. La disciplina se logra con prompts de fase explícitos, no con buenas intenciones.

## What Changes

- **`docs/opencode/prompts/main.md`**: Añadir nota explícita de integración SDD↔TDD en la sección Implementation — cada test deriva del scenario (WHEN/THEN + Test: type), RED obligatorio, evidencia por batch.
- **`.opencode/skills/sdd-workflow/SKILL.md`**: Phase 2 — cada scenario declara tipo de test (`Test: Unit | Integration | Contract | E2E`) con par positivo/negativo. Phase 4 — RED-GREEN-REFACTOR por tarea con evidencia del fallo RED en el reporte de batch.
- **`.opencode/skills/implementation-protocol/SKILL.md`**: Añadir paso RED obligatorio al protocolo de batch — escribir test fallido derivado del scenario antes de implementar, reportar razón del fallo.
- **`.opencode/skills/review-spec/SKILL.md`**: Añadir verificación — cada scenario declara `Test:` type, tiene par pos/neg, tipo coherente con el riesgo (transacción/concurrencia → Integration). Añadir como feasibility flag blocking.
- **`.opencode/skills/review-code/SKILL.md`**: Sección 5 (Testing) — verificar trazabilidad 1:1 scenario↔test, no solo "¿hay tests?".
- **`.agents/skills/test-driven-development/SKILL.md`**: Añadir nota de integración SDD — en modo SDD, tests derivan de spec scenarios.
- **`.opencode/skills/erp-domain-invariants/SKILL.md`**: Añadir guía de testing por invariante — dominio puro → unit; transacción/atomicidad → narrow integration (Testcontainers); concurrencia → integration con llamadas concurrentes.
  (removed — openspec-verify-change is OpenSpec-generated and would be overwritten on update; traceability 1:1 is enforced by review-spec and review-code per D4)
- **Templates RE** (`docs/requirements-engineering/user-story-bdd/TEMPLATE.md`, `docs/requirements-engineering/business-rules/TEMPLATE.md`): Añadir campo `Test:` a los scenarios Gherkin.
- **`AGENTS.md`**: Ya actualizado previamente con los skills relevantes.

**Importante**: Solo se modifican archivos **project-owned** (prompts, skills, templates, AGENTS.md). Los archivos generados por OpenSpec (`.opencode/commands/opsx-*.md`, `.opencode/skills/openspec-*/SKILL.md`) NO se tocan, ya que se sobrescribirían en una actualización de OpenSpec.

## Capabilities

### New Capabilities

- `tdd-sdd-integration`: (informational — no delta spec will exist because skip_specs: true; this capability label documents the process convention only) Convención y protocolo para derivar tests de spec scenarios en el flujo SDD, con RED-GREEN-REFACTOR por tarea y trazabilidad 1:1 scenario↔test.

### Modified Capabilities

(Ninguna — este change no modifica comportamiento de la aplicación, solo formaliza el proceso de desarrollo.)

## Impact

- **Archivos afectados**: 7 skills (sdd-workflow, implementation-protocol, review-spec, review-code, test-driven-development, erp-domain-invariants, AGENTS.md-verify-only), 1 prompt (main.md), 2 templates RE. AGENTS.md is verify-only (not edited by this change).
- **Sin impacto en código de aplicación**: No se modifican módulos, rutas, ni schema Prisma.
- **Sin breaking changes**.
- **Dependencias**: Ninguna externa. Reutiliza infraestructura existente (Vitest, Testcontainers, Playwright, Pact).

## Non-goals

- No se modifica ningún módulo de la aplicación (inventory, sales, etc.).
- No se añaden nuevos tests a la suite existente.
- No se cambia la configuración de CI/CD.
- No se modifican archivos generados por OpenSpec.
- No se introduce un nuevo framework de testing (se reutiliza Vitest + Testcontainers + Playwright + Pact).

## Riesgos

- **Riesgo bajo**: Los cambios son documentales/procedurales. No afectan runtime.
- **Riesgo de drift**: Si OpenSpec actualiza los skills generados, la convención `Test:` debe mantenerse via `main.md` y `review-spec` (project-owned), no via templates openspec (generados).

## Dependencias

- Ninguna dependencia externa.
- Prerequisito: skills `test-driven-development` y `erp-domain-invariants` ya instalados (completado previamente).
