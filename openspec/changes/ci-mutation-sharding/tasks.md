# Tasks - ci-mutation-sharding

## 1. Setup

- [ ] 1.1 (Conditional) Implement only if pilot (ci-mutation-testing 1.11) shows runtime > budget
- [ ] 1.2 Implement shard-planning job (emit matrix via fromJSON from critical-path inventory)
- [ ] 1.3 Implement parallel matrix sharding (`--mutate file:start-end`)
- [ ] 1.4 Implement custom JSON report merge (fail-closed: incomplete report ≠ regression)
- [ ] 1.5 Add test for merge script

## 2. Verificación

- [ ] 2.1 Run openspec validate ci-mutation-sharding --strict
- [ ] 2.2 Update docs/traceability/ci-mutation-sharding.md
- [ ] 2.3 Validate sharding + merge in staging
