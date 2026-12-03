# Proposal

## Why

El reporte de investigación del researcher identificó una caja `QUALITY (build-time)` con 6 items para el pipeline CI/CD empresarial, pero el doc `docs/ci-cd/ci-cd-pipeline-empresarial.md` aún contiene la caja antigua (3 líneas) y no documenta los límites, solapes ni decisiones de diseño descubiertos. Además, el diagrama 23.3 y la matriz §23.3.2 están desalineados con los hallazgos verificados (Dockle SÍ documenta exit codes, container-structure-test está en modo mantenimiento, dive exit 1 confirmado en código fuente, Trivy non-root requiere flag `--image-config-scanners misconfig` deshabilitado por defecto, Hadolint DL3057 HEALTHCHECK con severidad Ignore por defecto). Sin estos ajustes, el pipeline documentaría una caja QUALITY desactualizada y tomaría decisiones de gate basadas en supuestos no verificados.

## What Changes

- Reescribir la caja `QUALITY (build-time)` del doc (líneas 2924–2929) con los 6 items propuestos: Bundle Size Budget (size-limit), Bundle Analysis, Source maps (higiene, no bloqueante), Artifact Content Validation (container-structure-test), Etiquetas OCI + version.json (aserción de diseño propio), Image layer efficiency (dive).
- Registrar el movimiento a Stage 2 de Spectral, oasdiff y verificación tsconfig/Dockerfile, y reconciliar la matriz §23.3.2.
- Documentar la decisión "Dockle NO se añade" con rationale (solape con Trivy §3 + Hadolint), incluyendo el matiz de Trivy (`--image-config-scanners misconfig` deshabilitado por defecto) y el hueco residual de HEALTHCHECK (Hadolint DL3057 = Ignore default).
- Añadir sección de límites/pruebas pendientes cerca de la caja: CST exit codes sin documentar (probar empíricamente), modo mantenimiento, driver tar sin command tests, YAML de tests debe generarse en pipeline con el SHA; dive exit 1 confirmado en fuente; ZAP Low → source maps es higiene; NIST SSDF no exige inspeccionar la salida del build.
- Actualizar línea 2900 (`Metadatos de build: version.json + etiquetas OCI`) para enlazar con el nuevo item de coherencia del Stage 3.
- Sustituir las 3 líneas actuales del diagrama 23.3 (2925–2928) por las 6 del nuevo bloque, manteniendo cabecera y sangría, marcando bloqueantes vs informativos, añadiendo al pie las líneas de movimiento y solape.
- Verificar ancho ASCII (~86 chars/línea) del bloque.
- Decidir si el nuevo gate es bloqueante del stage o job independiente (precedente: `build-security-complete` línea 2920).
- Actualizar `docs/CONTEXT-CICD.md` solo cuando los jobs se implementen (ningún cambio necesario ahora; documentar el no-cambio).
- Reconciliar la matriz §23.3.2 del doc principal (filas QUALITY pre-build/post-build) con el nuevo contenido de la caja.
- Verificar `openspec list` y `docs/learning/quality-gates.md` para detectar changes activos que toquen QUALITY build-time.

## Capabilities

### New Capabilities

(none — este change es puramente de documentación y ajustes de especificación existente)

### Modified Capabilities

(none — no hay cambios de comportamiento del sistema; solo documentación)

## Impact

- Affected docs: `docs/ci-cd/ci-cd-pipeline-empresarial.md` (caja QUALITY build-time, diagrama 23.3, matriz §23.3.2, línea 2900), `docs/CONTEXT-CICD.md` (sin cambios ahora, documentado).
- No API, schema, código de aplicación ni workflows de CI/CD.
- Pure documentation change — no implementation of quality jobs.

## Non-goals

- No implementar los jobs de container-structure-test, dive ni source maps en GitHub Actions (solo documentar).
- No añadir Dockle (decisión tomada: solape con Trivy/Hadolint).
- No crear nuevos workflows de CI/CD.
- No modificar código de aplicación.

## Riesgos

- Bajo: el doc es extenso (~9,976 líneas); los ajustes deben preservar la alineación ASCII del diagrama 23.3.
- Bajo: la caja QUALITY debe mantener las convenciones del doc (marcadores BLOQUEANTE/INFORMATIVO, tags de fuente [SL]/[F1]/[DD]).
- Medio: la matriz §23.3.2 tiene filas QUALITY pre-build/post-build que deben reconciliarse con el nuevo contenido para no dejar contradictorias.

## Dependencias

- Depende de la verificación completada por el researcher (reporte de investigación verificado).
- Independiente de otros changes CI/CD (no toca workflows ni código).
