# Design

## Context

El job `frontend-budgets` ya está implementado en `ci.yml` y cableado a `prebuild-quality-complete.needs`. La config
existe en `apps/client/.size-limit.json` (3 budgets), `apps/client/.lighthouserc.json` (3 assertions) y
`apps/client/budget.json` (225 KB). Este change verifica la implementación, corrige las premisas falsas de los
artefactos originales y documenta el estado real y las mejoras pendientes.

## Goals / Non-Goals

**Goals:**

- Verificar que el job cumple estándares empresariales (SHA-pinned, timeout, permissions, path-scoped).
- Determinar si el gate de merge es efectivo y documentarlo con la topología real de agregadores.
- Definir mejoras opcionales (JSON output, más runs de Lighthouse).

**Non-Goals:**

- No reimplementar el job (ya existe).
- No cambiar budgets actuales (calibrados y verdes).
- No añadir nuevas dependencias.

## Decisions

### D1: El job ya es gate de merge — no hay binding pendiente en el ruleset

**Decisión:** `frontend-budgets` **sí** bloquea el merge hoy, sin binding propio. La cadena verificada es
`frontend-budgets` → `prebuild-quality-complete` → `CI Complete` → ruleset 21227644, y `CI Complete` es el **único**
required check del ruleset (`docs/CONTEXT-CICD.md` §3.2, API re-verificada 2026-11-17). Los sub-agregadores no se
bindearon a propósito: su enforcement llega transitivamente.

**Corrección de premisa:** `proposal.md`, el `design.md` original y el comentario del job en `ci.yml` afirmaban que
"ningún agregador es required check" y que "el último paso pendiente es marcar el job como required status check".
Ambas afirmaciones son falsas: §3.2 documenta lo contrario desde el change `ci-build-gates`. No existe acción
out-of-repo pendiente para este gate. Bindear `Prebuild Quality Complete` como check adicional sería redundante e
introduciría un required check extra que el repo decidió no tener.

### D2: El skip path-scoped sigue siendo fail-closed

**Decisión:** el veredicto de `prebuild-quality-complete` se calcula en
`scripts/ci/quality-aggregator-verdict.mjs`, que incluye `frontend-budgets` en `CLIENT_JOBS`. Un `skipped` solo se
autoriza si el evento no es `pull_request` o si `repo-discovery` reporta `client == 'false'`; cualquier otra
combinación devuelve `frontend-budgets: skipped` y exit 1. No hay agujero por path-scoping: si cambió el cliente y el
job no reporta verde, `Prebuild Quality Complete` falla y con él `CI Complete`.

### D3: Mejoras opcionales (fase 2) — no implementadas aquí

**Decisión:** añadir `--json` output de size-limit para trend tracking y subir `numberOfRuns` de 1 a 3 son mejoras
válidas pero **no se implementaron**: la primera exige un consumidor de la serie temporal (no existe) y la segunda
triplica el tiempo del job sin datos de flakiness que lo justifiquen (no hay runs rojos por ruido registrados). Se
documentan como pendientes en `tasks.md` (2.2 y 2.3) en lugar de aplicarlas a ciegas.

## Verification evidence (2026-12-03, local)

- Job (`ci.yml`): `actions/checkout@fbc6…` y `actions/upload-artifact@cf43…` SHA-pinned; `timeout-minutes: 15`;
  `permissions: contents: read`; `if: needs.repo-discovery.outputs.client == 'true' && github.event_name ==
'pull_request'`; presente en `prebuild-quality-complete.needs`.
- `.size-limit.json`: 3 entradas gzip (240 kB entry, 200 kB `Notes`, 700 kB total JS); `disablePlugins:
["@size-limit/esbuild"]` para medir el build real de Vite.
- `.lighthouserc.json`: 3 assertions en `error` (LCP ≤ 2500 ms, TBT ≤ 200 ms, `total-byte-weight` ≤ 230 400 B),
  `budgetsPath: "./budget.json"` y `budget.json` con `total: 225` KB.
- `npm run build --workspace=apps/client` → exit 0 (17.87 s).
- `npm run size --workspace=apps/client` → exit 0: 218.84 kB / 240 kB, 166.65 kB / 200 kB, 648.15 kB / 700 kB.
- `npm run lighthouse --workspace=apps/client` → exit 0, 1 run, assertions en verde, reporte en
  `apps/client/reports/lighthouse` (gitignored).
- Test negativo con config temporal de 1 kB (`npx size-limit --config .size-limit.tmp-1kb.json`) → exit **1**
  ("Package size limit has exceeded by 217.84 kB"); el config temporal se eliminó después.

## Deviations

- **V1 — premisa del ruleset invertida.** El change nació como "verificación + documentar binding pendiente"; la
  verificación demostró que el binding no falta. Se documentó el estado real en la tabla §23.5 de
  `docs/ci-cd/ci-cd-pipeline-empresarial.md` y se reescribió la Decisión D1/D2 en vez de copiar la premisa.
- **V2 — comentario obsoleto corregido en `ci.yml`.** El header del job decía "el último paso pendiente es marcarlo
  como required status check en branch protection de `main`". Se sustituyó por la cadena real de agregadores. Es un
  cambio de **comentario**, no de comportamiento: el `if`, los `needs`, los `steps` y los permisos quedan intactos.
- **V3 — §23.5 en lugar de "Item 1".** Las tasks citaban un "Item 1 en la caja QUALITY" que no existe en el
  documento; la caja ASCII de build-time ya marcaba size-limit como BLOQUEANTE. La tabla §23.5 ("Implicación para
  project-one") no listaba la herramienta, así que ahí se añadió la fila y la nota de estado verificado.
- **V4 — `docs/CONTEXT-CICD.md` sin cambios.** La task 3.2 era condicional ("si se añade nueva información"). §3.2
  ya describe correctamente `CI Complete` como único required check; añadir una sección sobre el job duplicaría
  información y la tabla de jobs de §3.3 tiene inconsistencias preexistentes (`ci-complete` figura como "no bound")
  que exceden este change.
- **V5 — mejoras de fase 2 no aplicadas.** Ver D3: se dejan documentadas como pendientes con su justificación, en
  lugar de añadir JSON sin consumidor o triplicar runs sin datos de flakiness.

## Risks / Trade-offs

- [Riesgo] `numberOfRuns: 1` puede ser flaky. → Mitigación: subir a 3 cuando haya datos de flakiness (pendiente 2.3).
- [Riesgo] Los budgets se miden sobre `dist/` real, no sobre una simulación. → Es la fuente correcta: `size-limit`
  usa `@size-limit/file` sobre el output de Vite y Lighthouse sirve ese mismo build con `vite preview`.

## Migration Plan

1. Verificar implementación existente (hecho).
2. Documentar estado real y pendientes (hecho).
3. Actualizar la fila de estado en `docs/ci-cd/ci-cd-pipeline-empresarial.md` §23.5 (hecho).

## Open Questions

- ¿Merece la pena `--json` de size-limit sin un dashboard que consuma la serie? (Recomendación: no hasta que exista
  consumidor; queda como pendiente 2.2.)
