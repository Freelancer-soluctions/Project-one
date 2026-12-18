# Proposal

## Why

Stage 8 (Performance) produce resultados de k6 (load, spike, stress, soak), Lighthouse y autoscaling, pero el
veredicto no puede salir del exit code de k6 ni de `handleSummary` (las expresiones de threshold son estáticas
y no comparan fases ni baseline). Sin un veredicto determinista post-proceso, Stage 9 no puede verificar
mecánicamente la integridad, el enlace y la vigencia del soak.

## What Changes

- Implementar `scripts/ci/perf-verdict.mjs`: post-proceso determinista, con pruebas unitarias, que lee
  `summary.json` + umbrales + `baseline.json` (+ modo warn-only/vinculante) y emite `perf-verdict.json`
  con secciones load, spike, 429 inesperados, Lighthouse*, autoscaling* → PASS | FAIL | WARN-ONLY | N/A.
  Corrida abortada o sin summary → FAIL (fail-closed). k6 exit code (99) es diagnóstico, no contrato.
- Definir esquema de `perf-run-record.json` (uno por corrida, incl. soak y stress): tipo, digest, commit,
  línea de versión, entorno, runner, fecha, veredicto, SHA-256 de cada archivo, SHA-256 de baseline.json usado.
- Escenarios del spike etiquetados por fase (base/burst/recovery) con comparación post-run.
- CPU del generador: muestreo `pidstat` en segundo plano (o proxy `dropped_iterations`), registrado en el run record.
- `baseline.json` versionado en el repo; cambios solo por PR (CODEOWNERS).
- Integración con el agregador `stage8-performance`/`stage8-complete` (poseído por `ci-stage8-performance-preconditions`).

## Capabilities

### New Capabilities

- `ci-stage8-performance-verdict`: veredicto determinista de performance + run record compartido con Stage 9.

### Modified Capabilities

- `ci-stage8-load-test-gate`, `ci-stage8-spike-test-gate`, `ci-stage8-soak-schedule`, `ci-stage8-stress-breakpoint`
  (añadir summary.json / perf-run-record.json).

## Impact

- Affected scripts: nuevo `scripts/ci/perf-verdict.mjs` + test.
- Affected workflows: `.github/workflows/ci.yml` (Stage 8 jobs).
- Affected docs: `docs/ci-cd/ci-cd-pipeline-empresarial.md` §72, §23.3.
- Agregador: `stage8-performance` (ya existe, poseído por `ci-stage8-performance-preconditions`).

## Non-goals

- No re-ejecuta las pruebas de performance (eso es Stage 8).
- No decide aprobación humana del deploy (eso es Stage 9 GOVERNANCE).

## Riesgos

- `handleSummary` no corre en hard abort (2º Ctrl+C, SIGKILL, panic, fallo de init) → missing summary → FAIL (fail-closed).
- `grafana/k6-action@v0.3.1` está archivado → migrar a `setup-k6-action` + `run-k6-action`.
- CPU del generador: límite del arnés invalida resultados (AWS guidance).

## Dependencias

- `ci-stage8-performance-preconditions`: topología del agregador (debe aterrizar antes).
- `ci-stage8-load-test-gate`, `ci-stage8-spike-test-gate`: productores de summary.json.
