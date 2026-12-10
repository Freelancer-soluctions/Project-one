## Purpose

Alineación de retries Playwright con la política de flaky.

## ADDED Requirements

### Requirement: Retries alineados

Los retries Playwright SHALL reflejar el estado flaky y `--fail-on-flaky-tests` SHALL ser opcional.

#### Scenario: Retries

- **WHEN** se ejecutan los tests Playwright
- **THEN** los retries reflejan el estado flaky y `--fail-on-flaky-tests` es opcional
