# Proposal

## Why

Stage 7 necesita visual regression post-deploy (solo frontend) como complemento de la regresión visual de
Stage 4 (PR-level). El estándar empresarial (Playwright docs, Testland, Argos) exige que las baselines se
generen en el MISMO entorno donde se comparan, con un solo renderer, y que se aprueben por un code owner
distinto del autor.

El box QUALITY revisado define: solo páginas clave, baseline propia de staging (separada de Stage 4),
Playwright toHaveScreenshot, sin subir capturas a terceros. CONDICIONAL: si staging no puede tener datos
deterministas, se elimina y queda Stage 4.

## What Changes

- Implementar job `quality-visual-regression` en Stage 7 que ejecuta Playwright toHaveScreenshot contra
  páginas clave del frontend desplegado en staging.
- Baseline propia de staging (separada de la de Stage 4).
- Precondición: siembra ejecutada (prisma db seed, con upsert) + reloj fijo (page.clock.setFixedTime antes de
  goto) + regiones dinámicas con mask; animations desactivadas por defecto.
- Playwright toHaveScreenshot sin subir capturas a terceros (self-hosted, sin Chromatic/Percy).
- CONDICIONAL: si staging no puede tener datos deterministas, o no se justifica una segunda baseline, se
  elimina y queda Stage 4.
- Bloqueante: NO (advisory en fase 1, calibración). Se promueve a bloqueante tras fijar maxDiffPixels, o se
  elimina si staging no logra determinismo.

## Capabilities

### New Capabilities

- `ci-stage7-visual-regression`: Visual Regression post-deploy (Playwright toHaveScreenshot, solo frontend,
  baseline propia de staging, condicional).

### Modified Capabilities

- (none)

## Impact

- Affected tests: `e2e/` (visual regression tests, páginas clave).
- Affected workflows: `.github/workflows/deploy.yml` (Stage 7), nuevo job `quality-visual-regression`.
- New spec: `openspec/specs/ci-stage7-visual-regression/spec.md`.
- Agregador: `stage7-quality-complete` (advisory — añade `quality-visual-regression` a needs).

## Non-goals

- No implementa Accessibility Audit (change separado `ci-stage7-a11y-audit`).
- No implementa Lighthouse CI (movido a Stage 8).
- No implementa content/brand review gate (ítem del checklist UAT).
- No implementa synthetic monitoring (change separado `ci-stage7-synthetic-monitoring`).
- No usa Chromatic/Percy (terceros innecesarios en plan Free).

## Riesgos

- Si staging no puede tener datos deterministas, el gate es flaky. Mitigación: kill-switch (se elimina).
- maxDiffPixels requiere calibración. Mitigación: advisory en fase 1, promover a bloqueante tras calibrar.
- Baseline de staging separada de Stage 4 → doble mantenimiento. Mitigación: solo si se justifica.

## Dependencias

- `ci-stage7-a11y-audit`: El agregador `stage7-quality-complete` debe existir (hosted by a11y-audit change).
- `ci-stage7-test-data-isolation`: Los datos de prueba deben ser deterministas (siembra + reloj fijo).

## Deltas consolidados (caja)

- Se añade a sí mismo al aggregator stage7-quality-complete (host pattern).
- Artefactos consumidos por Stage 9 compliance archive.
