# Proposal

## Why

Stage 9 (Approval & Governance) debe verificar mecánicamente el record de performance producido en Stage 8 sin
re-ejecutar las pruebas de carga. Hoy no existe un gate que: (1) verifique la integridad (SHA-256 de cada archivo
contra el run record), (2) vincule exactamente digest + commit del run record con el candidato que Stage 10 desplegará,
(3) tome la última corrida de soak exitosa desde su run record (requiere token con `actions:read`), (4) verifique que
`baseline.json` no se aflojó comparando contra el de `main`, (5) falle cerrado si el artifact/run expiró por
retención, y (6) bloquee si el veredicto de perf es FAIL (load/spike/429 inesperados).

Sin este gate, el deploy a producción puede proceder con un record de performance inválido o vencido, incumpliendo
CC8.1 (AICPA) e ISO/IEC 27002:2022 §8.32 (prueba y aceptación del cambio + registros del cambio).

## What Changes

- Implementar el script `scripts/ci/stage9-performance-verification.mjs` que descarga el perf-run-record y los
  artifacts por ID, verifica integridad SHA-256, enlace exacto, soak reciente, baseline no aflojado y veredicto;
  emite veredicto PASS/FAIL + referencia al record.
- Añadir el job `cd-stage9-performance-verification` en `.github/workflows/deploy.yml` (Stage 9 PERFORMANCE),
  enganchado a `stage9-performance`.
- Fallar cerrado en todos los casos de error (artifact ausente, hash distinto, run expirado, commit/digest distinto,
  soak vencido, baseline aflojado, veredicto FAIL).
- Documentar el contrato de consumo en `docs/ci-cd/ci-cd-pipeline-empresarial.md` §23.3 (caja PERFORMANCE de Stage 9).

## Capabilities

### New Capabilities

- `cd-stage9-performance-verification`: gate de verificación del record de performance (integridad, enlace, soak,
  baseline, veredicto).

### Modified Capabilities

- `.github/workflows/deploy.yml` (nuevo job en Stage 9 PERFORMANCE).
- `docs/ci-cd/ci-cd-pipeline-empresarial.md` (caja PERFORMANCE de Stage 9).

## Impact

- Affected scripts: nuevo `scripts/ci/stage9-performance-verification.mjs` + test.
- Affected workflows: `.github/workflows/deploy.yml`.
- Affected docs: `docs/ci-cd/ci-cd-pipeline-empresarial.md` §23.3, §71, §72.
- Agregador: `stage9-performance` (depende de `cd-stage9-aggregator-topology`).

## Non-goals

- No ejecuta ni repite las pruebas de performance (eso es Stage 8).
- No decide aprobación humana del deploy (eso es GOVERNANCE).
- No decide resultados de performance (eso es Stage 8, vía perf-verdict.mjs).

## Riesgos

- Artifact/run expirado por retención → gate falla cerrado; mitigación: `cd-stage9-evidence-archive` debe aterrizar antes
  o con este change.
- perf-run-record del soak/stress es lo que hoy falta (corridas programadas, no ligadas al RC) → sin ese registro Stage 9
  no tiene de dónde leer fecha/línea de versión/commit.
- Cross-run download requiere token con `actions:read` (ya usado por el UAT gate).

## Dependencias

- `cd-stage9-aggregator-topology` (debe aterrizar antes: escribe en `stage9-performance`).
- `ci-stage8-performance-verdict` (productor del perf-verdict.json y perf-run-record.json).
- `cd-stage9-evidence-archive` (copia duradera; debe aterrizar antes o con este change).
- `cd-stage9-acceptance-verification` (paralelo, independiente).
