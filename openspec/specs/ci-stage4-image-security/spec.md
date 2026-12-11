# ci-stage4-image-security Specification

## Purpose

GAPs de la caja SECURITY del Stage 4: secret scan de imagen y CIS hardening.

## Requirements

### Requirement: Image secret scan

El secret scan de imagen (Trivy secret scanner sobre la imagen final) SHALL cerrar el hueco residual de Stage 3 (base omitida).

#### Scenario: Secret scan

- **WHEN** se escanea la imagen final
- **THEN** Trivy secret scanner detecta secretos en la imagen completa (incluida base)

#### Scenario: Fail-closed

- **WHEN** Trivy detecta un secreto (exit code 1)
- **THEN** el job falla (blocking)

#### Scenario: Sin polling

- **WHEN** el job se ejecuta
- **THEN** descarga el transfer-package del mismo run (sin polling cross-workflow)

### Requirement: Container hardening / CIS

El container hardening (Trivy --compliance docker-cis-1.6.0) SHALL complementar Hadolint, con umbral de severidad HIGH+CRITICAL (Dockle fuera, decisión archivada).

#### Scenario: CIS

- **WHEN** se valida el hardening del contenedor
- **THEN** se ejecuta Trivy --compliance docker-cis-1.6.0 con umbral de severidad
