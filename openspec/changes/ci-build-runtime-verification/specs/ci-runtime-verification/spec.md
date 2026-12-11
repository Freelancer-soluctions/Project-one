# ci-runtime-verification

## ADDED Requirements

### Requirement: Verificación runtime centralizada

El sistema MUST verificar que todos los jobs de CI implementados en los changes originales pasan en runs reales de GitHub Actions.

#### Scenario: Trivy blocking scan passes on PR

- **GIVEN** el job `trivy` de `build.yml` con steps de retry, `.trivyignore` vinculado y `will_not_fix`/`end_of_life` visibles
- **WHEN** se ejecuta un PR de prueba
- **THEN** todos los steps del job `trivy` pasan sin error

#### Scenario: Trivy evidence steps pass on push to main

- **GIVEN** el job `trivy` con steps de evidencia (cosign verify-attestation, SBOM upload)
- **WHEN** se ejecuta un push a main
- **THEN** todos los steps de evidencia pasan y `cosign verify-attestation --type vuln` encuentra la atestación

#### Scenario: Malware scan steps pass on push to main

- **GIVEN** el job `trivy` con steps de malware scan
- **WHEN** se ejecuta un push a main
- **THEN** todos los steps de malware scan pasan

#### Scenario: Security aggregator required check linked

- **GIVEN** el ruleset 21227644 en GitHub
- **WHEN** se vincula `Build Security Complete` como required check independiente
- **THEN** un PR de prueba con `Build Security Complete` rojo es bloqueado

#### Scenario: Runner hardening permissions verified

- **GIVEN** el job `build` con permisos `contents: read` + `packages: write` y el job `attest` skipped en PR
- **WHEN** se ejecuta un PR de prueba y un push a main
- **THEN** los permisos se confirman en la UI y el attest job corre solo en push

#### Scenario: Harden-runner egress telemetry reported

- **GIVEN** harden-runner en audit mode en jobs `image` y `attest`
- **WHEN** se ejecuta un PR (image) y un push (attest)
- **THEN** se reporta telemetría de egress en el Step Summary sin bloquear tráfico

#### Scenario: Dependabot PRs created with correct grouping

- **GIVEN** la configuración de Dependabot con grouping y cooldown
- **WHEN** se ejecuta un ciclo semanal de Dependabot
- **THEN** se crean PRs con prefix `ci`, grouping correcto, y DCO/verify-signatures pasan

#### Scenario: Transfer package artifact and digest gate pass

- **GIVEN** el job `transfer-package` con artifact y gate de determinismo
- **WHEN** se ejecuta Stage 3 → Stage 5
- **THEN** el artifact se genera y el gate de digest pasa (platform-to-platform)
