# Stage 9 — Performance Record Verification

Change `cd-stage9-performance-verification`. **Bloqueante**. Verifica el
record de performance producido en Stage 8 SIN ejecutar ni repetir las pruebas
de carga. Consume el artifact de Stage 8 del mismo run
(`evidence-performance-*-<run_id>`) y el último soak exitoso de
`stage8-soak.yml`.

## 1. Script

`scripts/ci/stage9-performance-verification.mjs` (solo Node; sin dependencias
externas):

- Entradas: `--input <dir>` (repetible; artifacts de Stage 8),
  `--run-record <perf-run-record.json>`, `--perf-verdict <perf-verdict.json>`,
  `--candidate-baseline <baseline.json>`,
  `--main-baseline <e2e/performance/baseline.json>` (default),
  `--candidate-commit`, `--candidate-digest`, `--version-line`,
  `--soak-record <perf-run-record.json>`, `--soak-max-age-days` (default 30 o
  `STAGE9_SOAK_MAX_AGE_DAYS`), `--soak-workflow` (default `stage8-soak.yml`),
  `--mode auto|warn-only|blocking` (default `auto`),
  `--artifact-run-id` + `--artifact-name` (default
  `evidence-performance-load-gate`) + `--artifact-out` (descarga por ID con
  token `actions:read`), `--github-repository`, `--github-token`,
  `--github-api-base`, `--today`, `--now`, `--out`, `--github-output`.
- Salida: `stage9-performance-verification.json`
  (`kind: stage9-performance-verification`) con veredicto `PASS | FAIL`,
  `checks` por requisito, `reference` al record (commit, digest, línea de
  versión, fecha, `recordSha256`, soak) y `errors`.
- Exit: 0 PASS, 1 FAIL (fail-closed), 2 error de uso.

## 2. Checks

1. **Disponibilidad (fail-closed):** artifact/run record descargable; si
   expiró o falta → FAIL con razón `artifact expired`. Sin fallback
   automático: el release queda bloqueado hasta regenerar el record en Stage 8
   (la copia duradera es `cd-stage9-evidence-archive`).
2. **Integridad:** recalcula SHA-256 de cada archivo de `files` del
   `perf-run-record.json` y de `baseline.json` contra `baselineSha256`. Falta
   o distinto → FAIL.
3. **Enlace exacto:** `commit` + `digest` del run record == candidato de
   Stage 10 (`--candidate-commit`, `--candidate-digest`). Difiere o falta →
   FAIL.
4. **Soak reciente:** última corrida exitosa de `stage8-soak.yml` (run record
   tipo `soak` con verdict `PASS`), de la misma línea de versión y edad <=
   `--soak-max-age-days` (default 30, diseño propio). Se obtiene de
   `--soak-record` o del artifact `evidence-performance-soak-<id>` vía GitHub
   API con token `actions:read`. Ausente, vencido o de otra línea → FAIL.
5. **Baseline no aflojado:** `thresholds` (`p95Ms`, `errorRate`) del
   `baseline.json` del run record contra el versionado en `main`
   (`e2e/performance/baseline.json`). Un threshold mayor o ausente → FAIL.
6. **Veredicto:** `perf-verdict.json` (`kind: stage8-perf-verdict`); FAIL en
   `load`, `spike` o `unexpected429` → FAIL. `WARN-ONLY` se respeta según el
   modo: `warn-only` lo acepta; `auto` lo acepta solo si el veredicto declara
   `warnOnly: true` (ratchet); `blocking` lo escala a FAIL. También falla si
   el `verdict` del run record es `FAIL`.

## 3. Job en `deploy.yml`

- `cd-stage9-performance-verification` en Stage 9 PERFORMANCE,
  `needs: [deploy-staging, stage8-complete]`, `if: always()`,
  `permissions: { contents: read, actions: read }`, `timeout-minutes: 10`.
- Descarga `evidence-performance-*-<run_id>` del mismo run
  (`actions/download-artifact`), ejecuta el script con `e2e/performance/baseline.json`
  como baseline de `main`, `vars.STAGE9_CANDIDATE_VERSION_LINE` (opcional),
  `vars.STAGE9_SOAK_MAX_AGE_DAYS` (default 30) y
  `vars.STAGE9_PERF_VERDICT_MODE` (default `auto`).
- Sube `evidence-stage9-performance-verification-<run_id>` (retención 90 d).
- Agregador: `stage9-performance.needs = [cd-stage9-performance-verification]`.

## 4. Pruebas

`scripts/ci/stage9-performance-verification.test.mjs`: integridad (hash OK,
hash distinto, archivo ausente, baselineSha256 distinto), disponibilidad
(artifact expirado por run-id, token requerido, descarga ZIP + digest),
enlace exacto, soak (reciente, vencido, otra línea, fallido, fetch API,
artifact expirado), baseline (igual/estricto, aflojado, main ausente),
veredicto (PASS, FAIL por sección, WARN-ONLY por modo, ausente), gate completo,
CLI (PASS, manipulado, ausente), extracción ZIP con path traversal y wiring
del job/agregador en `deploy.yml`.

## 5. Límites

- No ejecuta ni repite load/spike/soak/autoscaling (eso es Stage 8).
- No decide la aprobación humana del deploy (eso es GOVERNANCE).
- La descarga real de artifacts por run-id y el fetch real del soak no se
  ejecutaron en GitHub Actions en este entorno; se probaron con `fetch`
  simulado y un ZIP stored de prueba.
- El productor `perf-verdict.json` / `perf-run-record.json` es
  `ci-stage8-performance-verdict`; el wiring completo de Stage 8 en
  `deploy.yml` (artifacts con `perf-run-record.json` y `perf-verdict.json`)
  debe estar presente para que el job pase en un run real. Si faltan el gate
  falla cerrado.
