# Proposal

## Why

El pipeline CI/CD no genera ningún informe de análisis de bundle (treemap de dependencias, tamaños por chunk, imports parciales). Los desarrolladores no tienen visibilidad de qué paquetes inflan el bundle ni de oportunidades de tree-shaking. El doc `docs/ci-cd/ci-cd-pipeline-empresarial.md` lista "Bundle Analysis (informe del analizador, importación parcial)" como item INFORMATIVO de la caja QUALITY (build-time). Este change implementa la generación y publicación del informe como artifact informativo (no gate).

## What Changes

- Añadir `rollup-plugin-visualizer` a `apps/client` devDependencies (sin cambios en la allowlist del root-manifest-guard: es requisito directo del workspace).
- Configurar el plugin en `apps/client/vite.config.js` (gated por env var `ANALYZE=true`).
- Añadir job `bundle-analysis` en `ci.yml` (Stage 2B, path-scoped `client`, `continue-on-error: true`, excluido del agregador).
- Generar `stats.html` + `stats.json` en `apps/client/reports/bundle/` (fuera de `dist/`) y subirlos como artifact (retention 14d).
- Actualizar doc para reflejar implementación.

## Capabilities

### New Capabilities

(none — este change implementa un job informativo sin cambio de comportamiento del sistema)

### Modified Capabilities

(none — no hay cambios de comportamiento; el job es informativo y no gate)

## Impact

- Affected code: `apps/client/vite.config.js` (plugin condicional), `apps/client/package.json` (nueva devDep).
- Affected workflows: `.github/workflows/ci.yml` (nuevo job `bundle-analysis`).
- Affected docs: `docs/ci-cd/ci-cd-pipeline-empresarial.md`.
- Affected config: ninguna (el root-manifest-guard sigue verde sin allowlist).

## Non-goals

- No establecer thresholds de tamaño (eso es Item 1, ya implementado).
- No publicar como GitHub Pages ni PR comment (fase 2).
- No añadir gate bloqueante (es informativo).

## Riesgos

- Bajo: nueva devDep en el workspace; el root-manifest-guard no necesita allowlist (verificado).
- Bajo: el plugin solo se activa con `ANALYZE=true`, no afecta builds normales.

## Dependencias

- Depende de `ci-quality-build-time-box` (change de documentación).
- Independiente de otros changes CI/CD.
