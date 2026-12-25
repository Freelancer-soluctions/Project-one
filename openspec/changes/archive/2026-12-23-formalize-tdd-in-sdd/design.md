# Design

## Context

Este change formaliza la integración TDD↔SDD que actualmente es implícita. El repo ya tiene toda la infraestructura de testing (Vitest, Testcontainers, Playwright, Pact, property tests) y skills de testing (`test-driven-development`, `vitest`, `react-testing-library`, `playwright-best-practices`). Lo que falta es conectar explícitamente el flujo SDD con TDD: cada scenario de spec debe declarar su tipo de test, y cada tarea de implementación debe seguir RED-GREEN-REFACTOR.

Ver proposal.md para la motivación completa.

## Goals / Non-Goals

**Goals:**

- Formalizar la derivación spec→test en los skills project-owned del flujo SDD.
- Establecer la convención `Test: Unit | Integration | Contract | E2E` por scenario.
- Establecer el protocolo RED-GREEN-REFACTOR por tarea en implementation-protocol.
- Establecer la verificación de trazabilidad 1:1 scenario↔test en review-spec y review-code.
- Añadir guía de testing por invariante en erp-domain-invariants.

**Non-Goals:**

- No modificar archivos generados por OpenSpec (commands, skills openspec-\*).
- No añadir tests a la suite existente.
- No cambiar configuración de CI/CD.
- No introducir nuevos frameworks de testing.

## Decisions

### D1: Solo archivos project-owned

**Decisión**: Modificar únicamente archivos que no son generados por OpenSpec (prompts, skills project-owned, templates RE, AGENTS.md).

**Rationale**: Los archivos `.opencode/commands/opsx-*.md` y `.opencode/skills/openspec-*/SKILL.md` tienen metadata `generatedBy: '1.13.1'` y se regeneran en `openspec init` / `openspec update`. Cualquier cambio en ellos se perdería. La convención `Test:` se propaga via `main.md` (que el agente lee siempre) y `review-spec` (que el reviewer verifica), no via templates openspec.

**Alternativas consideradas**:

- Modificar templates openspec-onboard: rechazado por riesgo de pérdida en update.
- Crear un template custom en `docs/`: aceptado parcialmente (templates RE ya existen en `docs/requirements-engineering/`).

### D2: Convención `Test:` en scenarios

**Decisión**: Añadir campo `Test: Unit | Integration | Contract | E2E` (y combinaciones como `Unit, Integration`) al final de cada scenario en specs y templates RE.

**Rationale**: Badri 2026 demuestra que si no se declara el tipo de test en la spec, el implementador (humano o agente) adivina. La declaración convierte la spec en un contrato testeable con trazabilidad verificable.

**Alternativas consideradas**:

- Usar un campo separado en el frontmatter del spec: rechazado por complejidad.
- Usar tags Gherkin (`@unit`, `@integration`): rechazado porque el repo no usa Cucumber/Gherkin literal, usa WHEN/THEN markdown.

### D3: RED-GREEN-REFACTOR por tarea en implementation-protocol

**Decisión**: Añadir al protocolo de batch el paso RED obligatorio: escribir test fallido derivado del scenario → verificar fallo por razón esperada → implementar mínimo → refactorizar con tests bloqueados.

**Rationale**: El skill `test-driven-development` ya tiene la Iron Law ("no production code without a failing test first"). Lo que falta es conectarla con el flujo de batches: cada tarea en tasks.md debe incluir implícitamente el ciclo RGR. El prompt de fase "FAILING + Stop." (Bruniaux 2026) reduce los casos en que el agente cuela implementación en la fase RED.

**Alternativas consideradas**:

- Crear un skill separado `tdd-in-sdd`: rechazado por redundancia; mejor integrar en skills existentes.

### D4: Verificación de trazabilidad en review-spec y review-code

**Decisión**: `review-spec` verifica que cada scenario declare `Test:` type y tenga par pos/neg. `review-code` verifica que cada scenario tenga un test correspondiente (1:1). La verificación en `openspec-verify-change` se omite porque es un skill generado por OpenSpec que se sobrescribiría en una actualización (D1); la trazabilidad 1:1 se enforcea exclusivamente via skills project-owned.

**Rationale**: La trazabilidad 1:1 es el mecanismo que asegura que la spec se cumple en código. Sin verificación explícita, los scenarios sin test pasan desapercibidos. Los enforcers project-owned (review-spec, review-code) son suficientes porque el agente lee ambos en cada review.

### D5: Guía de testing por invariante en erp-domain-invariants

**Decisión**: Añadir sección "Testing invariants" que mapea cada tipo de invariante a su capa de test correspondiente:

- Invariantes de dominio puro (cálculos, validaciones) → unit tests
- Invariantes de transacción (atomicidad, constraints) → narrow integration (Testcontainers)
- Invariantes de concurrencia (oversell, race conditions) → integration con llamadas concurrentes
- Invariantes de contrato (Ventas↔Inventario) → contract tests (Pact)

**Rationale**: El invariante `reserved ≤ onHand` solo se garantiza en la transacción. Un unit test de `computeAvailable` no detecta oversell. La guía asegura que cada invariante se prueba en la capa correcta.

## Risks / Trade-offs

- **Drift por actualización OpenSpec**: Los templates openspec-onboard se regeneran. Mitigación: la convención se propaga via main.md y review-spec (project-owned), no via templates openspec.
- **Overhead de documentación**: Añadir `Test:` a cada scenario requiere un poco más de esfuerzo en la spec. Mitigación: el campo es una sola línea por scenario.
- **Falsos positivos en review**: El reviewer podría marcar scenarios sin `Test:` como finding incluso cuando el tipo es obvio. Mitigación: la regla es "declarar el tipo", no "justificar el tipo".

## Migration Plan

No aplica — cambios son documentales/procedurales, sin migración de datos ni código.

## Open Questions

Ninguna — todas las decisiones son deferrables-safe y se resolvieron durante la investigación.
