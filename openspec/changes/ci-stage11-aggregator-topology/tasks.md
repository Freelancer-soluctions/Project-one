# Tasks - ci-stage11-aggregator-topology

## 1. Setup

- [x] 1.1 Add MODE_LABELS and DISABLED_JOBS entries for stage11-monitoring and stage11-complete
- [x] 1.2 Define STAGE11_TOPOLOGY map (mode → member jobs) with included/excluded lists
- [x] 1.3 Implement validateStage11Topology function + tests (Stage 10 analogue)
- [x] 1.4 Add conditional skip flags BTF_AVAILABLE and FRONTEND_ENABLED
- [x] 1.5 Wire sub-aggregator and stage11-complete jobs in deploy.yml
- [x] 1.6 Engage stage11-complete into deploy-production.needs (placeholder strategy for pending)
- [x] 1.7 Document ADVISORY-member non-failing semantics in design.md

## 2. Verificación

- [x] 2.1 Run openspec validate ci-stage11-aggregator-topology --strict
- [x] 2.2 Update docs/traceability/ci-stage11-aggregator-topology.md
- [x] 2.3 Run actionlint + aggregator tests (skip auth, topology, wiring)
