# api-breaking-changes-gate Specification (Delta)

## MODIFIED Requirements

### Requirement: Skip autorizado cuando base spec es invalido

El job `api-breaking-changes` SHALL omitir el paso oasdiff cuando el base spec en `origin/main` tiene refs inválidos para oasdiff (p. ej. `$ref: "#/components/schemas/Error"` directo como response). El job reporta success (no skip), y el aggregator no falla.

#### Scenario: Base spec con Error refs inválidos

- **WHEN** el base spec en `origin/main` tiene `$ref: "#/components/schemas/Error"` como response directo
- **THEN** el step "Resolve base spec availability" establece `exists=false`
- **AND** el paso oasdiff se omite
- **AND** el job reporta success
- **AND** el aggregator `prebuild-quality-complete` no falla

#### Scenario: Base spec válido

- **WHEN** el base spec en `origin/main` no tiene refs inválidos
- **THEN** el step "Resolve base spec availability" establece `exists=true`
- **AND** el paso oasdiff se ejecuta
- **AND** el aggregator verifica su resultado
