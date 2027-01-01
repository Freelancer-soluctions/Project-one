# Proposal

## Why

Stage 7 necesita un Release Readiness Report que calcule el veredicto (PASS solo si TESTING, SECURITY y QUALITY
pasan) y lo entregue como job summary + readiness.json en el artefacto de evidencia. El estándar empresarial
(NIST SSDF PS.3, SOC 2 CC8.1) exige evidencia tamper-evident de que todos los gates pasaron antes del deploy.

El agregador `stage7-complete` ya existe (hosted by `ci-stage7-e2e-regression`), pero no produce un reporte
estructurado con secciones por categoría y enlaces a los runs/artifacts que lo respaldan.

## What Changes

- Implementar job `governance-release-readiness-report` en Stage 7 que calcula el veredicto (PASS/FAIL) basado
  en los resultados de TESTING, SECURITY y QUALITY de Stage 7.
- Salida: job summary (markdown, ≤1 MiB por paso, ≤20 summaries por job) + readiness.json en el artefacto de
  evidencia.
- Secciones: funcional (E2E/smoke), seguridad (DAST, cloud posture), calidad (a11y, visual).
- Cada resultado enlaza al run/artefacto que lo respalda.
- El reporte NO es un dashboard/panel aparte (sin consumidores ni presupuesto); se genera como artifact.

## Capabilities

### New Capabilities

- `ci-stage7-release-readiness-report`: Job que calcula el veredicto de readiness (PASS/FAIL) con job summary
  - readiness.json, enlazando a runs/artifacts de respaldo.

### Modified Capabilities

- (none)

## Impact

- Affected workflows: `.github/workflows/deploy.yml` (Stage 7), nuevo job `governance-release-readiness-report`.
- New spec: `openspec/specs/ci-stage7-release-readiness-report/spec.md`.
- Agregador: `stage7-complete` (ya existe, hosted by e2e-regression). Este job tiene `needs: stage7-complete`.

## Non-goals

- No implementa firma del manifiesto (Stage 5/10).
- No implementa evidence archive/retención (Stage 9/11).
- No implementa change record/ticket linkage (Stage 9/10).
- No implementa immutable releases (Stage 10).
- No crea un dashboard/panel aparte (reemplazado por el reporte generado).
- Stage 9 security gate consumption: si ningún change de Stage 9 es dueño del security gate, registrar como Non-goal (eliminar el claim "Stage 9 consumes" de las propuestas de DAST y API-sec).

## Riesgos

- El reporte puede ser grande. Mitigación: job summary ≤1 MiB por paso, ≤20 summaries por job.
- Si un gate falla, el reporte debe reflejar el fallo. Mitigación: fail-closed (si cualquier gate falla, FAIL).

## Dependencias

- `ci-stage7-e2e-regression`: El agregador `stage7-complete` debe existir (hosted by e2e-regression).
- `ci-stage7-acceptance-record`: Consume el UAT sign-off y el SoD exception (no re-ejecuta UAT).
- `ci-stage7-a11y-audit`: Fuente del veredicto QUALITY (stage7-quality-complete). Puede no existir aún — QUALITY section será "NOT RUN" en ese caso.
- `ci-stage7-dast-active-scan`: Fuente del veredicto SECURITY (stage7-security-complete). Puede no existir aún — SECURITY section será "NOT RUN" en ese caso.

## Nota sobre dependencias

Los items `ci-stage7-testing-complete`, `ci-stage7-security-complete` y `ci-stage7-quality-complete` son **jobs** en
deploy.yml, no OpenSpec changes. Los cambios reales son ci-stage7-e2e-regression (host de testing+acceptance),
ci-stage7-dast-active-scan (host de security), y ci-stage7-a11y-audit (host de quality).

## Deltas consolidados (caja)

- Waiver vencido bloquea (regla de diseño propia) — ver change cd-stage9-waiver-expiry.
- Evidence manifest consumido por Stage 9 (compliance archive + security gate).
- Change record/ticket linkage movido a Stage 9/10 (Paso 6).
