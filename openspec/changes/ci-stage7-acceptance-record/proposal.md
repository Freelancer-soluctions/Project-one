# Proposal

## Why

Stage 7 necesita un registro de aceptación (Acceptance record) que combine UAT automatizado (tests con ID de
requisito del PRD, RTM) y UAT manual (checklist firmado). Este registro es consumido por Stage 9 (Approval) sin
repetir el UAT. El estándar empresarial (ISO/IEC/IEEE 29119, ISTQB) exige sign-off con entry/exit criteria y
audit trail.

Sin este change, el UAT no tiene trazabilidad formal y Stage 9 no tiene evidencia para aprobar el deploy a
producción.

## What Changes

- Implement UAT automatizado con tests etiquetados con ID de requisito del PRD (RTM).
- Implementar checklist manual firmado que alimenta el Acceptance record de GOVERNANCE.
- Stage 9 solo CONSUME este registro (no repite el UAT). El contrato de consumo está documentado en
  `docs/quality/test-evidence-convention.md` (patrón establecido por `ci-test-evidence`).
- El registro es fail-closed: si no hay sign-off, el deploy a producción no procede.
- El sign-off manual usa GitHub Environments con required reviewers, que es el mismo mecanismo que el approval
  de `deploy-production`. El Acceptance record documenta QUÉ se aprobó; el Environment approval documenta QUIÉN
  aprobó. Ambos son necesarios.

## Capabilities

### New Capabilities

- `ci-stage7-acceptance-record`: UAT automatizado (tests con ID de requisito PRD) + checklist manual firmado →
  Acceptance record consumido por Stage 9.

### Modified Capabilities

- (none)

## Impact

- Affected tests: `e2e/` (tests con tags de requisito PRD).
- Affected workflows: `.github/workflows/deploy.yml` (Stage 7), job `governance-acceptance-record`.
- New spec: `openspec/specs/ci-stage7-acceptance-record/spec.md`.
- Agregador: `stage7-acceptance-complete` (strict, needs governance-acceptance-record).

## Non-goals

- No implementa la regresión E2E completa (change separado `ci-stage7-e2e-regression`).
- No implementa synthetic monitoring (change separado `ci-stage7-synthetic-monitoring`).
- No implementa el approval gate de Stage 9 (ya existe, solo consume el registro).

## Riesgos

- UAT manual puede ser lento. Mitigación: automatizar la mayor parte, reservar manual para lo que la automatización no cubre.
- Checklist firmado sin revisión real (ritual vacío). Mitigación: evidencia automatizada como complemento.

## Dependencias

- `ci-stage7-e2e-regression`: La regresión E2E debe pasar antes del acceptance record.
- `ci-stage7-test-data-isolation`: Los datos de prueba deben estar aislados.

## Deltas consolidados (caja)

- Stage 9 solo CONSUME este registro (no repite UAT).
- Evidence manifest (release-readiness) alimenta Stage 9 compliance archive.
