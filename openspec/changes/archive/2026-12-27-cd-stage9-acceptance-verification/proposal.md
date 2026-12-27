# Proposal

## Why

Stage 9 (Approval & Governance) debe verificar el Acceptance record producido en Stage 7 sin re-ejecutar ni
re-firmar el UAT. Hoy no existe un gate que: (1) recalcule el SHA-256 de cada archivo contra el manifiesto,
(2) falle cerrado si el artifact/run ya expiró por retención, (3) vincule exactamente el commit SHA + digest del
manifiesto con el candidato que Stage 10 desplegará, (4) invalide el record ante un commit/digest nuevo, (5)
verifique completitud (checklist firmado, aprobador nombrado, criterios de aceptación definidos antes con IDs de
requisito del PRD, sin pendientes), (6) bloquee si hay waivers vencidos, (7) verifique la existencia de la excepción
SoD cuando aprobador = autor, y (8) conserve y bloquee ante un record "rejected".

Sin este gate, el deploy a producción puede proceder con un record de aceptación inválido, manipulado o vencido,
incumpliendo CC8.1 (AICPA) e ISO/IEC 27002:2022 §8.32 b)/d)/g).

## What Changes

- Implementar el script `scripts/ci/stage9-acceptance-verification.mjs` que descarga el artifact por ID
  (run-id + token con `actions:read`), recalcula SHA-256, valida disponibilidad, enlace exacto, vigencia, completitud,
  waivers, SoD y rechazo; emite veredicto PASS/FAIL + referencia al record.
- Añadir el job `cd-stage9-acceptance-verification` en `.github/workflows/deploy.yml` (Stage 9 TESTING), enganchado
  a `stage9-testing`.
- Fallar cerrado en todos los casos de error (artifact ausente, hash distinto, run expirado, commit/digest distinto,
  waiver vencido, record rechazado).
- Hotfix: gate no se salta; checklist reducido + post-revisión (§71.5).
- Documentar el contrato de consumo en `docs/quality/test-evidence-convention.md` §5.3 (ya actualizado).

## Capabilities

### New Capabilities

- `cd-stage9-acceptance-verification`: gate de verificación del Acceptance record (integridad, disponibilidad, enlace
  exacto, vigencia, completitud, waivers, SoD, rechazo).

### Modified Capabilities

- `.github/workflows/deploy.yml` (nuevo job en Stage 9 TESTING).
- `docs/quality/test-evidence-convention.md` (ya actualizado en §5.3).

## Impact

- Affected scripts: nuevo `scripts/ci/stage9-acceptance-verification.mjs` + test.
- Affected workflows: `.github/workflows/deploy.yml`.
- Affected docs: `docs/quality/test-evidence-convention.md`, `docs/ci-cd/ci-cd-pipeline-empresarial.md` §71.
- Agregador: `stage9-testing` (depende de `cd-stage9-aggregator-topology`).

## Non-goals

- No ejecuta ni repite UAT (eso es Stage 7).
- No firma manual (la firma ocurre en Stage 7).
- No aprueba el deploy humano (eso es GOVERNANCE / Manual-Environment Protection Rules).
- No decide resultados de performance (eso es la sub-caja GOVERNANCE/PERFORMANCE).

## Riesgos

- Artifact expirado por retención → gate falla cerrado; mitigación: `cd-stage9-evidence-archive` debe aterrizar antes o
  con este change para dejar copia duradera.
- Falso positivo si el manifiesto no trae SHA-256 por archivo → depende de `ci-stage7-acceptance-record` (amplificar si
  falta).
- Hotfix con checklist reducido puede saltarse controles → mitigación: post-revisión ≤5 días hábiles + time-boxed
  waiver.

## Dependencias

- `cd-stage9-aggregator-topology` (debe aterrizar antes: escribe en `stage9-testing`).
- `cd-stage9-evidence-archive` (copia duradera; debe aterrizar antes o con este change).
- `cd-stage9-waiver-expiry` (registro de waivers; paralelo).
- `ci-stage7-acceptance-record` (productor del record y manifiesto; amplificar si faltan campos).
- `cd-stage9-approval-workflow-dispatch` (independiente; GOVERNANCE).
