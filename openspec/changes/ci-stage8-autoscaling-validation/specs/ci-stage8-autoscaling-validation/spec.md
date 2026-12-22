# Spec - ci-stage8-autoscaling-validation

## ADDED Requirements

### Requirement: Auto-scaling validation conditional on production HPA

When production has HPA, staging HPA MUST be identical to production with explicit behavior; measure scale decision -> replicas Ready -> p95 recovered; scale-in after load drops. If staging does not scale nodes like production: record "nivel nodo NO validado".

#### Scenario: HPA absent -> N/A

- WHEN production has no HPA
- THEN the job is marked N/A (authorized conditional skip in aggregator).

#### Scenario: Node level not validated

- WHEN staging does not scale nodes like production
- THEN the run records "nivel nodo NO validado".
