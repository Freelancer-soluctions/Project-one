# Spec Delta

## ADDED Requirements

### Requirement: Merge de reportes de mutación per-shard antes del gate

Cuando la corrida de mutación particiona el scope en shards (artifacts `reports/mutation/shards/`), un paso de merge SHALL unir los `mutation.json` per-shard en un único reporte consolidado (`reports/mutation/mutation.json`) **antes** de (1) la comparación de baseline, (2) el cruce con cobertura de `ci-coverage-mutation-cross` y (3) la publicación de surviving mutants. El paso de merge SHALL validar presencia con el mismo espíritu que el guard N=0 de cobertura: shards declaradas pero reportes ausentes → `::error::` + `exit 1` (nunca un score calculado sobre un subconjunto parcial leído como global); con un solo reporte (sin sharding) el paso es un no-op idempotente. El score consolidado SHALL derivar de la unión de mutantes (killed + survived + no-coverage), no del promedio de scores por shard.

#### Scenario: Dos shards de mutación se fusionan

- **WHEN** la corrida produce `reports/mutation/shards/mutation-1.json` y `mutation-2.json`
- **THEN** existe un `reports/mutation/mutation.json` consolidado cuyo score se calcula de la unión de mutantes, y baseline-check y `ci-coverage-mutation-cross` lo consumen a él
- **Test:** Integration

#### Scenario: Reporte de shard ausente

- **WHEN** la configuración declara 2 shards de mutación pero sólo existe 1 `mutation-*.json`
- **THEN** el merge termina con `::error::` + `exit 1` listando el índice faltante, sin emitir un score parcial
- **Test:** Integration

#### Scenario: Sin sharding el merge es no-op

- **WHEN** sólo existe un `mutation.json` (corrida single-runner)
- **THEN** el paso lo valida y lo deja como reporte consolidado sin transformación, y el resto del pipeline no nota diferencia
- **Test:** Integration
