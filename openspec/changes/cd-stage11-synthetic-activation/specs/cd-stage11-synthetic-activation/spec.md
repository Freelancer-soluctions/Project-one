# Spec - cd-stage11-synthetic-activation

## ADDED Requirements

### Requirement: Synthetic monitoring activation owned by Stage 11

Stage 11 MUST own synthetic monitoring activation: scheduled Playwright @smoke workflow every 6 h (~600 min/mes), gated by vars.SYNTHETIC_MONITORING_ENABLED. Checkly Hobby is not for production.

#### Scenario: Var disabled -> no cron execution

- WHEN vars.SYNTHETIC_MONITORING_ENABLED != 'true'
- THEN the scheduled job does not execute (gate holds).

#### Scenario: Var enabled -> cron runs

- WHEN vars.SYNTHETIC_MONITORING_ENABLED == 'true'
- THEN the cron executes every 6 h.
