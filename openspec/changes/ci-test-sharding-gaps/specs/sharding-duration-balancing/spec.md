# Spec Delta — sharding-duration-balancing

## Purpose

Evaluate duration-based shard balancing (CircleCI/Buildkite style) using existing per-file duration data from tia-history.json.

## ADDED Requirements

### Requirement: Duration-based balancing SHALL be evaluated

The project SHALL evaluate `vitest-shard-balancer` or wait for Vitest#9184 and document the decision.

#### Scenario: Evaluation completed

- **WHEN** the evaluation is complete
- **THEN** a decision document SHALL exist with pros/cons
- **AND** the decision SHALL be: adopt vitest-shard-balancer OR wait for native support
- **Test:** Unit

### Requirement: If adopted, sequence.sequencer ownership boundary SHALL be renegotiated

If duration balancing is adopted, the ownership boundary (currently "do not touch sequence.sequencer") SHALL be explicitly renegotiated.

#### Scenario: Ownership renegotiated (conditional)

- **WHEN** duration balancing is adopted
- **THEN** the enabling change SHALL explicitly revisit the sequence.sequencer ownership rule
- **Test:** Unit
