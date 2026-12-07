# Design

## Context

El frontend usa `sourcemap: 'hidden'` en Vite: los `.map` se emiten en `dist/assets/` pero el JS publicado no lleva el
comentario `sourceMappingURL`, así que el navegador nunca los pide. La exposición pública ya está cubierta por
`frontend-headers-smoke` (`build.yml`), que comprueba que `*.map` devuelve 404 en el entorno servido. Lo que faltaba
era verificar el **artefacto en sí**: que los mapas se generan y que el JS no filtra referencias.

## Goals / Non-Goals

**Goals:**

- Verificar que `.map` se generan en `dist/`.
- Verificar que ningún `.js` contiene `sourceMappingURL`.
- Publicar el veredicto como artifact (informativo).

**Non-Goals:**

- No subir source maps a un sistema de errores (fase 2: no hay proveedor en el repo).
- No añadir gate bloqueante (ZAP 200009 = Risk: Low).
- No modificar `vite.config.js` (ya tiene `sourcemap: 'hidden'`).

## Decisions

### D1: Job informativo (excluido del agregador)

**Decisión:** `continue-on-error: true` y fuera de `prebuild-quality-complete.needs`. Patrón: `eslint-v10-advisory`.
Verificado: no figura en los 23 `needs` del agregador.

**Rationale:** Es higiene, no un gate de seguridad. Aun así el step **sale 1** cuando una condición falla: el check se
ve en rojo en el PR sin poder bloquear el merge (misma semántica que un advisory que reporta).

### D2: Dos verificaciones sobre el artefacto

**Decisión:** (a) `find dist -name '*.map'` ≥ 1; (b) `grep -rl sourceMappingURL dist --include='*.js'` = 0 archivos.

**Rationale:** (a) garantiza que el debugging es posible con los mapas emitidos; (b) garantiza que el bundle no pide
mapas al público (lo que además rompería la premisa del 404 de nginx).

### D3: Sin dependencias nuevas

**Decisión:** solo `npm run build`, `find`, `grep` y shell.

**Rationale:** El job no necesita más; evita tocar el árbol de dependencias y la allowlist del manifest raíz.

### D4: Detalles enterprise del job

**Decisión:** `name: 'Prebuild Quality: Source Maps Hygiene'`, `if:` path-scoped (`client == 'true' && pull_request`),
`needs: repo-discovery`, `runs-on: ubuntu-latest`, `timeout-minutes: 10`, `continue-on-error: true`,
`permissions: { contents: read }`, checkout/upload SHA-pinned (`fbc6…` v5, `cf43…` v7),
`persist-credentials: false`, `fetch-depth: 0`.

**Rationale:** Consistencia con los estándares del repo (zizmor, SHA-pinning, permisos mínimos, timeout).

### D5: Reporte de verificación

**Decisión:** el step escribe `apps/client/reports/sourcemaps-hygiene.txt` (conteo de `.map`, número de `.js` con
`sourceMappingURL` y estado OK/FAIL), lo replica en `$GITHUB_STEP_SUMMARY` y se sube como artifact
`sourcemaps-hygiene-pr` (`if: always()`, `if-no-files-found: warn`, `retention-days: 14`).

**Rationale:** Evidencia auditable (NIST SSDF PS.3.1) y misma ubicación que los demás reportes del workspace
(`reports/lighthouse`, `reports/bundle`), que ya está gitignored.

### D6: Shell robusto

**Decisión:** el step usa `set -uo pipefail` (el `-e` lo inyecta `shell: bash` del runner, por lo que está
activamente presente aunque no se declare en el script). El guard `|| true` neutraliza el abort cuando `grep -rl`
sale 1 (sin coincidencias, que es el resultado esperado), y el veredicto se decide de forma explícita al final.

**Rationale:** `grep -rl` sin coincidencias sale **1** — que es el resultado esperado — y con `-e` (inyectado por el
runner) habría abortado el step antes de escribir el reporte si no existiera el guard `|| true`. El guard
`[ ! -d "$DIST" ]` cubre el caso de un build que no deja output. **El guard es load-bearing:** retirarlo por parecer
redundante (asumiendo que "no hay -e") provocaría abort del step en el caso bueno y runs rojos.

## Verification evidence (2026-12-03, local)

- Build local (`npm run build --workspace=apps/client`): **71** archivos `.map` en `apps/client/dist/assets/` y
  **0** archivos `.js` con `sourceMappingURL`.
- Lógica del step ejecutada con el `dist` real → reporte `estado: OK`, exit **0**. Verificado que el reporte tiene
  exactamente las 6 líneas esperadas (sin `integer expression expected` ni fragmento huérfano; la variante de 7 líneas
  con `0 (esperado 0)` huérfano era la firma del bug ya corregido).
- Lógica ejecutada contra un `dist` sintético (sin `.map` y con `sourceMappingURL`) → `estado: FAIL`,
  `::error::source maps hygiene FAIL (.map=0, sourceMappingURL=1)`, exit **1**.
- `ci.yml` parseado: job con `continue-on-error: true`, `timeout-minutes: 10`, 5 steps, `if` path-scoped, ausente de
  `prebuild-quality-complete.needs`.
- Gates: `actionlint` 0 · `yamllint -c .config/.yamllint.yml` 0 · markdownlint 0 · vale 0 · `prettier --check`
  limpio · `openspec validate --strict` válido.
- Diagrama ASCII del doc: las dos líneas reescritas conservan exactamente 88 caracteres (alineación intacta).

## Deviations

- **V1 — "Item 3" no existe y la caja ASCII mentía.** El texto decía "Source maps: ocultos, subidos al sistema de
  errores y fuera de lo publicado", pero **no hay subida**: no existe proveedor de error tracking y es non-goal del
  change. Se reescribieron las dos líneas del diagrama (88 columnas respetadas) a "generados y ocultos (sin
  sourceMappingURL); fuera de lo publicado. Subida a error tracker PENDIENTE", y se ajustaron la fila §23.4, una fila
  nueva en §23.5 y una nota de estado.
- **V2 — ubicación del reporte.** `apps/client/reports/sourcemaps-hygiene.txt` (el design decía `reports/…` sin
  calificar), coherente con `reports/lighthouse` y `reports/bundle`, ya gitignored.
- **V3 — el step falla pero el job no bloquea.** El design no fijaba el exit code; se eligió salir 1 en FAIL para que
  el advisory se vea en rojo, manteniendo `continue-on-error: true` a nivel de job para no teñir el agregador.
- **V4 — registro de gates.** Se añadió además la fila en `docs/learning/quality-policy.md` §2 (no pedida
  explícitamente), porque es el registro SSOT de jobs de calidad y ya incluye a los otros advisory.

## Risks / Trade-offs

- [Riesgo] Duplica el build del cliente (~20 s) en cada PR que toca `apps/client`. → Aceptado: el job es PR-only y
  path-scoped; el coste se compensa con evidencia de higiene por PR.
- [Riesgo] Un cambio futuro a `sourcemap: true` (no `hidden`) generaría `sourceMappingURL` y haría fallar el job. →
  Es exactamente lo que debe detectar; como advisory, avisa sin bloquear.

## Migration Plan

1. Añadir el job `frontend-sourcemaps-hygiene` en `ci.yml` (hecho).
2. Documentar estado real y pendiente de subida (hecho).

## Open Questions

- ¿Subir los mapas a un sistema de errores? (Fase 2; requiere proveedor y credenciales, hoy inexistentes.)
