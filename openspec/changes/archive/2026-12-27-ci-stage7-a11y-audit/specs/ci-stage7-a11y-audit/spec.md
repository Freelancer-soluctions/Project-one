# Spec Delta

## Purpose

Accessibility Audit post-deploy (axe-core, roles completos, datos reales) con política de bloqueo ratchet y
reporte advisory wcag22aa. ÚNICO dueño de accesibilidad (movida desde TESTING). Host de `stage7-quality-complete`.

## ADDED Requirements

### Requirement: Accessibility audit job in Stage 7

The system SHALL have a `quality-a11y-audit` job in the Stage 7 (post-deploy) workflow that runs axe-core
(@axe-core/playwright) on all roles and key pages with real data, in a single job that iterates roles (not a matrix).

#### Scenario: Job exists

- **WHEN** the Stage 7 workflow runs
- **THEN** the `quality-a11y-audit` job executes

#### Scenario: Job is blocking (floor)

- **WHEN** a NEW violation is detected (not in the baseline snapshot)
- **THEN** the job fails (fail-closed)

#### Scenario: Single job, not matrix

- **WHEN** the audit runs
- **THEN** it iterates roles within a single job (not a matrix, to avoid per-job minute rounding and setup repetition)

### Requirement: Blocking floor (wcag2a/aa, wcag21a/aa)

The system SHALL block on tags wcag2a/aa and wcag21a/aa for NEW violations only (ratchet policy).

#### Scenario: New violation blocks

- **WHEN** a violation not in the baseline snapshot is detected
- **THEN** the job fails (fail-closed)

#### Scenario: Existing violation tolerated

- **WHEN** a violation is in the baseline snapshot (violationFingerprints)
- **THEN** it is tolerated (no failure) with owner and deadline documented

### Requirement: Advisory report (wcag22aa + manual checklist 2.2)

The system SHALL report (not block) on wcag22aa (target-size, disabled by default) and the manual 2.2 AA checklist
(2.4.11, 2.5.7, 3.2.6, 3.3.7, 3.3.8) until a client or regulation requires them.

#### Scenario: wcag22aa reported

- **WHEN** the audit runs
- **THEN** wcag22aa violations are reported but do not block

#### Scenario: Manual checklist 2.2 reported

- **WHEN** the audit runs
- **THEN** the manual 2.2 AA checklist is reported but does not block

### Requirement: No exclude() or disableRules()

The system SHALL NOT use exclude() or disableRules() in the audit (they hide new violations too).

#### Scenario: No exclusion

- **WHEN** the audit runs
- **THEN** no exclude() or disableRules() are used

### Requirement: Baseline ratchet (violationFingerprints)

The system SHALL use Playwright's violationFingerprints snapshot to tolerate existing violations and fail on new ones.

#### Scenario: Snapshot used

- **WHEN** the audit runs
- **THEN** violationFingerprints snapshot is used to determine new vs existing violations

#### Scenario: Each tolerated violation has owner and deadline

- **WHEN** a violation is in the baseline
- **THEN** it has an owner and deadline documented (design decision)

### Requirement: Evidence as artifact

The system SHALL attach results via testInfo.attach for the Acceptance record.

#### Scenario: Evidence attached

- **WHEN** the audit completes
- **THEN** results are attached via testInfo.attach (insumo del Acceptance record)

### Requirement: Aggregator strict verdict

The system SHALL be the host of `stage7-quality-complete` aggregator (strict, no skips) and shall add it to
`stage7-complete` needs.

#### Scenario: Host creates aggregator

- **WHEN** the change is implemented
- **THEN** `stage7-quality-complete` is created with `needs: [quality-a11y-audit, quality-visual-regression]`

#### Scenario: Aggregator fails if a11y fails

- **WHEN** the `quality-a11y-audit` job fails
- **THEN** the `stage7-quality-complete` aggregator fails (fail-closed)

#### Scenario: Mode registered

- **WHEN** the change is implemented
- **THEN** mode `stage7-quality` is registered in `scripts/ci/stage-aggregator-verdict.mjs` with tests
