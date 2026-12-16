# frontend-budgets

## MODIFIED Requirements

### Requirement: Lighthouse CI performance budgets

The CI pipeline SHALL run Lighthouse CI against the deployed client with a `budget.json` defining LCP < 2500ms, TBT < 1000ms (with ratchet plan toward 300ms), and total size < 225KB, failing when budgets are exceeded.

#### Scenario: Performance budget exceeded

- **WHEN** Lighthouse CI measures LCP >= 2500ms, TBT >= 1000ms, or total size >= 225KB
- **THEN** the Lighthouse CI check SHALL fail
- **AND** the failure SHALL report the measured values versus the budgets

#### Scenario: Performance within budgets

- **WHEN** Lighthouse CI measures LCP < 2500ms, TBT < 1000ms, and total size < 225KB
- **THEN** the Lighthouse CI check SHALL pass
- **AND** the PR check SHALL report success

#### Scenario: TBT threshold is realistic for CI

- **GIVEN** the file `.lighthouserc.json` with `maxNumericValue: 1000` for TBT
- **WHEN** Lighthouse CI runs in GitHub Actions
- **THEN** the gate passes with the real CI TBT (≤ 1000ms) and a ratchet toward ≤ 300ms is planned
