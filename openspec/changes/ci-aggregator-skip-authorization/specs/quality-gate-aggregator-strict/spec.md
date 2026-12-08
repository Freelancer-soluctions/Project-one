# quality-gate-aggregator-strict Specification (Delta)

## MODIFIED Requirements

### Requirement: Agregador tolera skips de jobs con pre-condicion invalida

El agregador `prebuild-quality-complete` SHALL tolerar el skip de jobs cuya pre-condicion es inválida (p. ej. `api-breaking-changes` cuando el base spec no es parseable por oasdiff). El skip se autoriza registrando el job en `DISABLED_JOBS` del agregador, o verificando la pre-condicion en el step correspondiente.

#### Scenario: Base spec inválido para oasdiff

- **WHEN** el base spec en `origin/main` tiene refs inválidos para oasdiff
- **THEN** el step "Resolve base spec availability" establece `exists=false`
- **AND** el paso oasdiff se omite
- **AND** el job `api-breaking-changes` reporta success
- **AND** el agregador no falla

#### Scenario: Base spec válido para oasdiff

- **WHEN** el base spec en `origin/main` es válido para oasdiff
- **THEN** el step "Resolve base spec availability" establece `exists=true`
- **AND** el paso oasdiff se ejecuta
- **AND** el agregador verifica su resultado
