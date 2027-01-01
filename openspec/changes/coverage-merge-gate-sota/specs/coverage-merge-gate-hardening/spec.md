# Spec Delta

## ADDED Requirements

### Requirement: Reintento acotado del merge ante fallo transitorio

El paso de merge y la descarga de artifacts del puente SHALL tener un reintento acotado ante fallo transitorio (máximo 1 reintento por paso), para absorber fallos efímeros de red o de `download-artifact` sin bloquear el PR por una causa no real. El reintento SHALL preservar el fail-closed: si el fallo persiste tras el reintento, el job termina con `::error::` de mensaje distinto según la entrada fallida (descarga vs merge) y `exit 1`. Bajo ningún escenario el reintento SHALL convertir un fallo en verde, publicar cobertura parcial, saltarse la validación N=0 ni ocultar el fallo de una shard; el número de intentos SHALL ser visible en el log y en el step summary.

#### Scenario: Fallo transitorio de descarga se recupera

- **WHEN** la primera ejecución de `download-artifact` falla por un error transitorio y el reintento (único) tiene éxito
- **THEN** el puente continúa con la validación N=0 y el merge normales, y el step summary registra que el paso requirió 1 reintento
- **Test:** Integration

#### Scenario: Fallo persistente sigue siendo rojo

- **WHEN** el paso de merge (o la descarga) falla también en el reintento
- **THEN** el job termina con `::error::` específico del paso fallido y `exit 1` — nunca se publica cobertura parcial ni se emite verde
- **Test:** Integration

#### Scenario: El reintento no enmascara artifacts inexistentes

- **WHEN** el fallo real es la ausencia de artifacts de shard (guard N=0)
- **THEN** la validación de presencia ocurre ANTES del merge y falla directamente con su `::error::` propio, sin gastar el reintento de merge en un caso que no es transitorio
- **Test:** Integration
