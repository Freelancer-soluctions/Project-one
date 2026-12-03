# Design

## Context

El job `trivy` de `build.yml` (L363-484 tras este change; L360-416 antes) ya bloquea CRITICAL+HIGH con fix (`exit-code: '1'`). Los huecos son: (1) `--ignore-unfixed` oculta `will_not_fix`/`fix_deferred`/`end_of_life`; (2) no hay retry en descarga de BD; (3) no existe `.trivyignore`, y si se crea, no está vinculado a `security/exceptions.yml`.

Hechos verificados contra el repo y el binario real (Trivy 0.77.0, 2026-12-02) antes de implementar: el job no tenía `actions/checkout`; `--ignore-unfixed` == `--ignore-status affected,will_not_fix,fix_deferred,` + `end_of_life`; los estados `will_not_fix`/`fix_deferred` solo los emiten Debian y RHEL y `end_of_life` tampoco aparece en Alpine; `trivy image --download-db-only --no-progress` funciona sin target (exit 0, ~8s); `trivy-action@v0.36.0` instala `setup-trivy@v0.2.6` con `version: v0.70.0` por default; `setup-trivy` declara los inputs `version`, `path`, `cache`, `token`, `github-server-url` (no hay `cache-dir`).

Referencia: proposal.md — Why.

## Goals / Non-Goals

**Goals:**

- Añadir retry (3 intentos) en descarga de BD de Trivy; fail-closed si se agota.
- Añadir step que falle si hay hallazgos en el grupo `will_not_fix`/`fix_deferred`/`end_of_life` sin excepción documentada.
- Vincular `.trivyignore` a `security/exceptions.yml` (máx 90 días).

**Non-Goals:**

- No cambiar la severidad del escaneo.
- No añadir un job nuevo.

## Decisions

**D1: Retry vía pre-step `trivy image --download-db-only` con CLI pineado**

- Añadir un step que instala Trivy CLI vía `aquasecurity/setup-trivy` (acción ya usada transitivamente por trivy-action, no es nueva en el toolchain) pineado a SHA 40-char (`3fb12ec1…` = v0.2.6), luego ejecuta `trivy image --download-db-only` con retry (3 intentos, bucle shell `for attempt in 1 2 3`). Si los 3 intentos fallan → exit 1 (fail-closed).
- `TRIVY_CACHE_DIR` se exporta a nivel de job como `${{ github.workspace }}/.cache/trivy` (mismo valor que trivy-action usa por defecto en su input `cache-dir`) para que el scan posterior reutilice la BD descargada.
- **Versión de Trivy fijada a `v0.70.0`** en `setup-trivy`: es la que `trivy-action@v0.36.0` instala por default; correr el pre-step con otra versión dejaría dos versiones de Trivy compartiendo la misma BD.
- **`cache: 'false'` en ambos steps de `trivy-action`** (el default es `true`): su step interno `actions/cache` restaura un snapshot de la BD sobre `.cache/trivy` y podría pisar la BD recién descargada, dejando el retry decorativo. Sin cache, el scan bloqueante reutiliza la BD fresca del pre-step (Trivy solo la re-descarga si está vieja).
- Alternativa A: instalar Trivy CLI vía mise. Rechazada: añade dependencia de mise en el job `trivy` que hoy solo usa trivy-action, y trivy no está en MANAGED_TOOLS.
- Alternativa B: usar trivy-action con retry action pineada. Rechazada: añade complejidad y otra action a pinear.
- Rationale: el pre-step `trivy image --download-db-only` es el mecanismo nativo de Trivy para pre-descargar la BD; el retry se hace en shell sobre el CLI.

**D2: Step separado para will_not_fix/EOL con script dedicado**

- Un step que ejecuta `trivy image --format json` sobre la imagen publicada (mismo `$IMAGE_REF` por `env`, nunca interpolado en `run:` — PRD regla #5) y pasa el JSON a `scripts/ci/validate-trivy-unfixed.mjs` en un step separado ("Verify will_not_fix / EOL findings").
- El scan JSON usa `--scanners vuln --severity CRITICAL,HIGH --skip-db-update`: la BD ya está descargada por D1 y el step no depende de red. Ambos steps llevan `if: always()` para seguir reportando el grupo sin-fix aunque el scan bloqueante falle (el job ya es rojo en ese caso).
- El script filtra hallazgos CRITICAL/HIGH con `status` en `{will_not_fix, fix_deferred, end_of_life}`, excluye CVEs cuyo id coincide con una excepción activa en `security/exceptions.yml` (`tool: trivy`, `finding` = id exacto del CVE, `expires >= hoy`; el schema completo lo valida `security-exceptions-check`), y falla (exit 1) si queda alguno sin excepción. `scope` no se evalúa en este gate (documental).
- Fail-closed: si el JSON no existe, está vacío, no parsea, no tiene `Results`, o el YAML de excepciones no parsea o no tiene `exceptions` → exit 1 (matching el patrón de `validate-sbom.mjs`).
- Nuevo script + test, siguiendo el patrón de `security-exceptions.mjs` y `toolchain-audit.mjs` (testeados con `npm run test:scripts`).
- Alternativa: cambiar el step blocking para no usar `--ignore-unfixed`. Rechazada porque cambiaría el comportamiento del gate existente; mejor un step separado.

**D3: Vinculación `.trivyignore` → `security/exceptions.yml`**

- Si se crea `.trivyignore`, cada entrada debe tener un ID que exista en `security/exceptions.yml` con `expires` ≤ 90 días. El job `security-exceptions-check` valida las excepciones (ya blocking), pero la vinculación `.trivyignore` → excepción es documentada-only en este change (enforcement completo se añadirá cuando se cree `.trivyignore`).
- Documentar en `docs/CONTEXT-CICD.md` §29.

**D4: El job necesita `actions/checkout`**

- El job `trivy` solo ejecutaba `trivy-action` + `upload-sarif` (no requerían el repo en el workspace). Los steps nuevos leen `scripts/ci/validate-trivy-unfixed.mjs` y `security/exceptions.yml`, así que se añade `actions/checkout` con el SHA ya usado en el resto de workflows y `persist-credentials: false`.
- No se añade `permissions` nuevo: `contents: read` + `packages: read` ya estaban.

**D5: El grupo sin-fix está vacío con la base actual (verificado)**

- `trivy image --skip-db-update --severity CRITICAL,HIGH node:22-alpine` → 35 hallazgos, todos con `Status: fixed` (BD 2026-12-02); Alpine no emite `will_not_fix`/`fix_deferred`/`end_of_life` (Trivy: esos estados son de Debian y RHEL). El step pasa con 0 hallazgos hoy.
- Se implementa igualmente (fail-closed, coste ~1 scan extra) como cierre del hueco para cuando cambie la base o aparezca un hallazgo de ese grupo; el valor del change es que el hueco deje de ser silencioso, no que hoy haya rojo. Documentado en `docs/CONTEXT-CICD.md` §29.1 para no vender cobertura inexistente.

## Risks / Trade-offs

- [Riesgo] El retry añade ~30s si la BD falla. Aceptable.
- [Riesgo] El grupo will_not_fix/EOL puede tener falsos positivos. Mitigación: excepción documentada en `security/exceptions.yml`.
- [Trade-off] Un scan extra (JSON) por ejecución del job, solo en push/merge_group (el job no corre en PR).
- [Riesgo] Un fallo de red en `--download-db-only` tras 3 intentos deja el job rojo sin hallazgos reales; es el comportamiento fail-closed pedido, y es preferible a escanear con una BD obsoleta.

## Migration Plan

1. Añadir `actions/checkout` al job `trivy` (D4) y `env: TRIVY_CACHE_DIR` a nivel de job.
2. Añadir pre-step `setup-trivy` (v0.70.0) + descarga de BD con retry en `build.yml` job `trivy`, y `cache: 'false'` en los dos `trivy-action` (D1).
3. Crear `scripts/ci/validate-trivy-unfixed.mjs` + `validate-trivy-unfixed.test.mjs`.
4. Añadir steps "Trivy scan (JSON — inventario sin filtro de fix)" + "Verify will_not_fix / EOL findings".
5. Documentar vinculación `.trivyignore` → `security/exceptions.yml` (máx 90 días) y la realidad de los estados en Alpine (D5) en `docs/CONTEXT-CICD.md` §29.1; corregir el ref de líneas del job (ahora `build.yml:363-484`).
6. Ejecutar `actionlint` sobre `build.yml` y `npm run test:scripts`.

## Rollback

Revertir el commit. Sin efectos secundarios.
