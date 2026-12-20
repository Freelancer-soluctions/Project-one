# Tasks - ci-stage11-aggregator-topology

## 1. Setup

- [ ] 1.1 Add MODE_LABELS and DISABLED_JOBS entries for stage11-monitoring and stage11-complete
- [ ] 1.2 Define STAGE11_TOPOLOGY map (mode → member jobs) with included/excluded lists
- [ ] 1.3 Implement validateStage11Topology function + tests (Stage 10 analogue)
- [ ] 1.4 Add conditional skip flags BTF_AVAILABLE and FRONTEND_ENABLED
- [ ] 1.5 Wire sub-aggregator and stage11-complete jobs in deploy.yml
- [ ] 1.6 Engage stage11-complete into deploy-production.needs (placeholder strategy for pending)
- [ ] 1.7 Document ADVISORY-member non-failing semantics in design.md

## 2. Verificación

- [ ] 2.1 Run openspec validate ci-stage11-aggregator-topology --strict
- [ ] 2.2 Update docs/traceability/ci-stage11-aggregator-topology.md
- [ ] 2.3 Run actionlint + aggregator tests (skip auth, topology, wiring)
