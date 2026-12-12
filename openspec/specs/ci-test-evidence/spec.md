# ci-test-evidence Specification

## Purpose

Convención y estándar de producción de evidencia (JUnit + traces/capturas) como artifact en todos los jobs de Stage 4,
con naming/retención consistentes (≤400 días en GH + export externo para 7 años), contenido mínimo por tipo de job,
alineado con `ci-build-scan-evidence`, como insumo del Stage 9.

## Requirements

### Requirement: Convención publicada primero (doc-only)

La convención de evidencia SHALL publicarse como documentación antes de que los jobs de test implementen sus artifacts,
para evitar rework.

#### Scenario: Convención doc-only

- **WHEN** se inicia la Fase 1 de implementación
- **THEN** la convención de naming/retención/contenido mínimo está documentada
- **AND** los jobs de Fase 1/2 la adoptan desde el inicio

### Requirement: Evidencia en todos los jobs de Stage 4

Todos los jobs de test del Stage 4 SHALL subir JUnit + traces/capturas como artifact con `if: always()`, salvo
`image-boot-smoke` (logs, sin JUnit) y el job `e2e` completo (deshabilitado, `if: false`).

#### Scenario: Upload

- **WHEN** un job de test del Stage 4 finaliza (éxito o fallo)
- **THEN** se sube un artifact con JUnit + traces/capturas

### Requirement: Convención de naming

Los artifacts SHALL seguir la convención `evidence-<job>-<run_id>`.

#### Scenario: Naming

- **WHEN** se sube un artifact de evidencia
- **THEN** su nombre sigue `evidence-<job>-<run_id>`

### Requirement: Retención diferenciada (≤400 días en GH + export externo)

Los artifacts de debugging SHALL tener retención ≤400 días en GitHub Actions. La retención de 7 años (SOC2) SHALL
lograrse vía export a un almacén inmutable externo (S3 Object Lock / OCI registry).

#### Scenario: Retención

- **WHEN** se sube un artifact de evidencia
- **THEN** se aplica retención ≤400 días en GH
- **AND** el export externo cubre la retención de 7 años

### Requirement: Contenido mínimo por tipo de job

Cada tipo de job SHALL definir su contenido mínimo de evidencia (JUnit para tests, PNGs para visual, JSON de violaciones
para a11y, JUnit para Schemathesis).

#### Scenario: Contenido mínimo

- **WHEN** se sube un artifact de evidencia
- **THEN** contiene el mínimo definido para su tipo de job

### Requirement: Alineación de principios (no de naming literal)

La convención SHALL alinearse en **principios** (fail-closed, contenido mínimo, insumo de Stage 9) con el resto del
pipeline; se documenta explícitamente que `ci-build-scan-evidence` usa atestación `cosign-vuln` a GHCR (no artifacts
nombrados ni retention-days), por lo que la alineación es de principios, no de naming literal.

#### Scenario: Alineación de principios

- **WHEN** se compara la convención con `ci-build-scan-evidence`
- **THEN** ambos siguen fail-closed y aportan evidencia como insumo de Stage 9
- **AND** se documenta que build-scan-evidence usa atestación GHCR (no artifacts nombrados)

### Requirement: Consumo en Stage 9 (condicionado)

El Compliance evidence archive (Stage 9) SHALL consumir estos artifacts como insumo del audit trail, bloqueado hasta que
Stage 9 exista (o se defina un contrato/interface documentado).

#### Scenario: Consumo

- **WHEN** el Stage 9 se ejecuta
- **THEN** consume los artifacts de evidencia del Stage 4 para el audit trail
- **AND** si Stage 9 no existe, se define un contrato/interface documentado
