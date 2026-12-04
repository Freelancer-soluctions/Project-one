# Proposal

## Why

El pipeline no analiza la eficiencia de las capas de la imagen Docker. No hay verificación de que la imagen no desperdicie bytes (capas redundantes, archivos duplicados). `dive` es la herramienta verificada que analiza la eficiencia de capas y sale con exit code 1 cuando una regla se incumple. dive es "beta quality" según su README y el README no documenta el código de salida (verificado empíricamente con 0.13.1: 0 = pass, 1 = regla incumplida o imagen ilegible). El doc lista "Image layer efficiency (dive CI)" como item de la caja QUALITY (build-time).

## What Changes

- Crear `.dive-ci` en la raíz con reglas (lowestEfficiency: 0.9, highestWastedBytes: 50MiB, highestUserWastedPercent: 0.2).
- Añadir job `image-layer-efficiency` en build.yml (post-build, blocking), que exporta la imagen a un tar con buildx y ejecuta dive con `--ci --source docker-archive` (sin daemon Docker).
- Pinear dive **0.13.1** vía Mise (`aqua:wagoodman/dive` en `mise.toml` + `mise.lock`), no por descarga manual.
- Cablear al agregador `build-quality-complete`.
- Actualizar doc para reflejar implementación.

## Capabilities

### New Capabilities

(none — este change implementa un job de verificación sin cambio de comportamiento del sistema)

### Modified Capabilities

(none — no hay cambios de comportamiento; el job es de verificación)

## Impact

- Affected workflows: `.github/workflows/build.yml` (nuevo job `image-layer-efficiency`).
- Affected config: `.dive-ci` (nuevo archivo en raíz).
- Affected docs: `docs/ci-cd/ci-cd-pipeline-empresarial.md`.
- No cambios en código de aplicación ni en dependencias.

## Non-goals

- No modificar el Dockerfile (solo análisis).
- No subir a `continue-on-error: true` inicialmente (es blocking desde el día 1, con rollback documentado).
- No calibrar los umbrales de `.dive-ci` (fase 2, después de observar runs reales).

## Riesgos

- Medio: dive es "beta quality" y puede ser flaky. Mitigación: calibrar thresholds 2-4 semanas, rollback path documentado (2 líneas).
- Bajo: build local en el job es pesado (~10-20 min). Mitigación: cache de BuildKit layers.
- Bajo: exit code 1 confirmado empíricamente. **Corregido durante la implementación:** `--ci` **+** `--json` devuelve 0
  sin evaluar reglas, así que el gate (`--ci`) y el informe (`--json`) van en steps separados.

## Dependencias

- Depende de `ci-quality-build-time-box` (change de documentación).
- Depende de `ci-artifact-content-validation` (crea el agregador `build-quality-complete`).
- Independiente de otros changes CI/CD (excepto el agregador).
