# Tasks - ci-mutation-sharding

## 1. Setup

- [x] 1.1 (Conditional) Implement only if pilot (ci-mutation-testing 1.11) shows runtime > budget — implementado opt-in (default 1 shard; activación >1 pendiente del piloto 1.11)
- [x] 1.2 Implement shard-planning job (emit matrix via fromJSON from critical-path inventory)
- [x] 1.3 Implement parallel matrix sharding (`--mutate file:start-end`)
- [x] 1.4 Implement custom JSON report merge (fail-closed: incomplete report ≠ regression)
- [x] 1.5 Add test for merge script

## 2. Verificación

- [x] 2.1 Run openspec validate ci-mutation-sharding --strict
- [x] 2.2 Update docs/traceability/ci-mutation-sharding.md
- [ ] 2.3 Validate sharding + merge in staging — pendiente: requiere corrida real en staging con `shards > 1`; no ejecutado en este entorno (`unverified`)
