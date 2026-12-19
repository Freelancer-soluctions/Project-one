# Proposal

## Why

Stage 7 necesita un Accessibility Audit post-deploy como ÚNICO dueño de accesibilidad (movida desde TESTING).
El estándar empresarial (W3C WCAG-EM 2.0, EN 301 549 V4.1.1, Res. MinTIC 1519/2020) exige evaluación
con muestra representativa de vistas, reporte de hallazgos, y política de bloqueo basada en snapshot de huellas
(violationFingerprints) que falla ante violaciones NUEVAS.

Stage 4 ya tiene axe-core por PR (`ci-a11y-gate`, job `a11y-gate`, baseline-ratchet implementado). Este change
extiende la auditoría a entorno desplegado con roles completos y datos reales.

## What Changes

- Implementar job `quality-a11y-audit` en Stage 7 que ejecuta axe-core (@axe-core/playwright) en todos los
  roles y páginas clave con datos reales, en UN solo job que recorre los roles (no matriz).
- Bloqueante (piso): tags wcag2a/aa, wcag21a/aa. Informe (hasta que cliente/norma lo exija): wcag22aa
  (target-size, desactivada por defecto) y checklist manual 2.2 AA (2.4.11, 2.5.7, 3.2.6, 3.3.7, 3.3.8).
- Política de bloqueo: snapshot de huellas (violationFingerprints) con violaciones existentes; una NUEVA falla.
  NO usar exclude()/disableRules() (ocultan también las nuevas). Cada violación tolerada con responsable y
  fecha límite.
- Marco: hoy EN 301 549 V3.2.1 (WCAG 2.1). V4.1.1 (WCAG 2.2) publicada 2-sep-2026, aún NO citada; objetivo
  de citación 22-ene-2027. Colombia: Res. MinTIC 1519/2020 (WCAG 2.1, entidades públicas y sujetos obligados).
  Si un cliente es ente público o está en la UE → endurecer.
- Accessibility Insights for Web cubre WCAG 2.1 AA; el checklist 2.2 es propio.
- Evidencia: resultados adjuntos con testInfo.attach → Acceptance record.
- Anfitrión de `stage7-quality-complete` aggregator (strict, no skips): este change lo crea con `needs: [quality-a11y-audit]`; `ci-stage7-visual-regression` se añade a sí mismo (patrón host, igual que security: DAST crea, API-sec añade).

## Capabilities

### New Capabilities

- `ci-stage7-a11y-audit`: Accessibility Audit post-deploy (axe-core, roles completos, datos reales) con
  política de bloqueo ratchet y reporte advisory wcag22aa.

### Modified Capabilities

- `ci-a11y-gate`: Extiende el baseline-ratchet de Stage 4 (axe por PR, datos de prueba) a entorno desplegado
  con roles completos. No duplica; reutiliza el mismo baseline.

## Impact

- Affected tests: `e2e/` (tests de accesibilidad con axe-core, roles completos).
- Affected workflows: `.github/workflows/deploy.yml` (Stage 7), nuevo job `quality-a11y-audit`.
- New spec: `openspec/specs/ci-stage7-a11y-audit/spec.md`.
- Modified spec: `openspec/specs/ci-a11y-gate/spec.md`.
- Agregador: `stage7-quality-complete` (strict, no skips) — este change es el anfitrión (crea con needs: [quality-a11y-audit]); ci-stage7-visual-regression se añade a sí mismo.

## Non-goals

- No implementa DAST Active Scan (change separado `ci-stage7-dast-active-scan`).
- No implementa visual regression (change separado `ci-stage7-visual-regression`).
- No implementa synthetic monitoring (change separado `ci-stage7-synthetic-monitoring`).
- No implementa Lighthouse CI (movido a Stage 8).
- No implementa content/brand review gate (ítem del checklist UAT en `ci-stage7-acceptance-record`).
- No duplica `ci-a11y-gate` (Stage 4, axe por PR, datos de prueba).

## Riesgos

- axe solo automatiza ~57% de las violaciones (Deque). Mitigación: checklist manual 2.2 no opcional.
- Si staging no puede tener datos deterministas, la auditoría puede ser flaky. Mitigación: usar datos reales de staging.
- El marco legal puede cambiar (citación EN 301 549 V4.1.1). Mitigación: regla de endurecimiento si cliente es ente público o UE.

## Dependencias

- `ci-a11y-gate`: El baseline-ratchet de Stage 4 debe existir (ya implementado).
- `ci-stage7-acceptance-record`: La evidencia (testInfo.attach) alimenta el Acceptance record.
- `ci-stage7-e2e-regression`: El job corre en el mismo Stage 7 post-deploy (needs: stage7-testing-complete).
