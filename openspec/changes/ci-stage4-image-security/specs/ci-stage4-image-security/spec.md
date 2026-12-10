## Purpose

GAPs de la caja SECURITY del Stage 4: secret scan de imagen y CIS hardening.

## ADDED Requirements

### Requirement: Image secret scan

El secret scan de imagen (Trivy secret scanner sobre la imagen final) SHALL cerrar el hueco residual de Stage 3 (base omitida).

#### Scenario: Secret scan

- **WHEN** se escanea la imagen final
- **THEN** Trivy secret scanner detecta secretos en la imagen completa (incluida base)

### Requirement: Container hardening / CIS

El container hardening (Trivy --compliance docker-cis-1.6.0) SHALL complementar Hadolint, con umbral de severidad HIGH+CRITICAL (Dockle fuera, decisión archivada).

#### Scenario: CIS

- **WHEN** se valida el hardening del contenedor
- **THEN** se ejecuta Trivy --compliance docker-cis-1.6.0 con umbral de severidad
