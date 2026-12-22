# Spec - ci-stage8-resource-usage-observation

## ADDED Requirements

### Requirement: Resource usage observation (no own gate)

CPU/memory per pod MUST be sampled via metrics-server during runs and uploaded as artifact. I/O, pools, FDs only if staging has Prometheus; otherwise "no disponible".

#### Scenario: Prometheus absent

- WHEN staging has no Prometheus
- THEN I/O/pools/FDs are recorded as "no disponible" (non-blocking).
