# Spec - ci-stage8-performance-budget-lighthouse

## ADDED Requirements

### Requirement: Lighthouse CI conditional on frontend (warn until dispersion measured)

Lighthouse CI MUST run only for frontend, with per-metric asserts, median of 3-5 runs, filesystem upload, a11y category off, no score gate initially. Warn until dispersion is measured (3 repeated runs of same build), then blocking.

#### Scenario: Dispersion not measured -> warn

- WHEN dispersion has not been measured
- THEN the gate is warn-only (non-blocking).
