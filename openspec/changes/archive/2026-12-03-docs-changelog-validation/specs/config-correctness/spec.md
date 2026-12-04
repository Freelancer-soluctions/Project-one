## Purpose

Extends `config-correctness` beyond JS/Prettier tooling to documentation correctness: a single-source markdownlint
configuration that gates Markdown structure, a single-source Vale configuration for the prose checks the corpus can
actually pass, a `docs-validation` CI job wired into the quality aggregator, and a Spanish reference document that
describes the implemented setup.

## ADDED Requirements

### Requirement: Markdown structure validation for docs and changelog

The system SHALL validate Markdown structure with `markdownlint-cli` using `.config/.markdownlint.json` as the single
source of truth: `default: true`, `MD013` with `line_length: 120`, `tables: false` and `code_blocks: false`, `MD033`
disabled, `MD041` disabled, `MD024` with `siblings_only: true`, `MD036` disabled, `MD046` set to `fenced` and `MD049`
set to `underscore` (intentional deviations documented in `docs-normalize` design D2/D3 to keep parity with Prettier). Artifacts and non-doc trees SHALL
be excluded via `.config/.markdownlintignore` (`node_modules/`, `dist/`, `build/`, `coverage/`, `storybook-static/`,
`.github/styles/`, `reports/`, lockfiles, generated Prisma output), and legacy files SHALL be grandfather-listed with
an explicit retirement policy (each entry leaves the list once normalized). `docs/product/changelog.md` SHALL be
linted under the same config; there is no root `CHANGELOG.md`. Root scripts SHALL expose the same config:
`docs:lint` (auto-fix) and `docs:check` (gate, no `--fix`).

#### Scenario: Single config used everywhere

- **WHEN** `npm run docs:check` runs locally, in a hook, or in the `docs-validation` job
- **THEN** all of them SHALL resolve rules from `.config/.markdownlint.json`
- **AND** no second markdownlint config file SHALL exist in the tree

#### Scenario: Generated files are skipped, docs are linted

- **WHEN** markdownlint scans the repository
- **THEN** files under `node_modules/`, `dist/`, `build/`, `coverage/` and `storybook-static/` SHALL be skipped via `.config/.markdownlintignore`
- **AND** files under `docs/` that are not grandfather-listed SHALL still be linted

#### Scenario: Gate mode does not rewrite files

- **WHEN** `npm run docs:check` (CI) runs
- **THEN** it SHALL run markdownlint WITHOUT `--fix` and exit non-zero on violations

#### Scenario: Auto-fix mode available locally

- **WHEN** a developer or the pre-commit hook runs `npm run docs:lint`
- **THEN** fixable rules (MD004, MD007, MD009, MD012, MD030, MD031, MD032, MD047, …) SHALL be corrected in place

#### Scenario: Table and snippet lines are not length violations

- **WHEN** `docs/product/changelog.md` or a doc with a wide reference table contains a line longer than 120 characters inside a table or a fenced code block
- **THEN** `MD013` SHALL NOT report it (`tables: false`, `code_blocks: false`)
- **AND** a prose line over 120 characters SHALL still be reported

#### Scenario: Missing reference definition still fails

- **WHEN** a doc uses a reference link whose definition is absent (e.g. `[1][2]` with no `[2]: …`)
- **THEN** `MD052` SHALL report it and `docs:check` SHALL exit non-zero

### Requirement: Prose validation with Vale (phase 1 scope)

The system SHALL validate prose with Vale using `.config/.vale.ini` as the single source of truth: `StylesPath = ../.github/styles`, `MinAlertLevel = error`, `Vocab = ProjectOne`, a `[*.{md,mdx}]` section based on `Vale`, and a `BlockIgnores` entry for a leading `---` block. Because Vale core ships no Spanish dictionary and the project vocabulary
would enforce a casing the corpus mixes, the `[*.{md,mdx}]` section SHALL keep `Vale.Spelling` and `Vale.Terms`
disabled in phase 1 with the reason documented in the config, leaving `Vale.Repetition` and front-matter parsing as
the active checks. `.github/styles/` SHALL contain the project vocabulary. Root scripts SHALL expose `docs:vale`
(report over `docs/`, `--minAlertLevel=error`); Vale SHALL be installed from GitHub Releases via `mise`
(`aqua:vale-cli/vale`) locally and from a pinned release in CI, never from npm.

#### Scenario: Vale runs over the whole docs tree

- **WHEN** `mise exec -- npm run docs:vale` runs
- **THEN** Vale SHALL scan `docs/` and exit 0 when there are no findings at error level
- **AND** it SHALL NOT abort on a document whose leading `---` block is not valid YAML

#### Scenario: Malformed leading front-matter is fixed at the source

- **WHEN** a doc starts with `---` and the block cannot be parsed as YAML
- **THEN** the file SHALL be corrected (delimiter removed or block made valid), because `E201` aborts the whole run instead of reporting a finding

#### Scenario: Vale is not an npm dependency

- **WHEN** `package.json` dependencies and devDependencies are read
- **THEN** no `vale` npm package SHALL be declared
- **AND** `docs:vale` SHALL rely on the `vale` binary (mise / pinned GitHub Release) with `--config .config/.vale.ini`

### Requirement: CI docs-validation job in the quality substage

`.github/workflows/ci.yml` SHALL define a `docs-validation` job inside SUBSTAGE 2B, depending on `repo-discovery`, running on `pull_request` with `actions/checkout@v5` and `./.github/actions/setup-monorepo`, executing `npm run docs:check` (blocking) and `npm run docs:vale` (advisory, after installing the pinned Vale release). The job SHALL
be listed in the `needs` of the `prebuild-quality-complete` aggregator and SHALL publish the markdownlint count in the
job summary. No standalone `docs-validation.yml` workflow SHALL be created.

#### Scenario: Job lives in ci.yml substage 2B

- **WHEN** `.github/workflows/ci.yml` is read
- **THEN** a `docs-validation` job SHALL exist within the SUBSTAGE 2B section
- **AND** no `.github/workflows/docs-validation.yml` file SHALL exist

#### Scenario: Markdownlint failure fails the job and the aggregator

- **WHEN** `npm run docs:check` finds violations
- **THEN** the `docs-validation` job SHALL fail (no `continue-on-error`)
- **AND** `prebuild-quality-complete` SHALL report failure, blocking the merge

#### Scenario: Vale never blocks the merge in phase 1

- **WHEN** Vale installation or `docs:vale` fails
- **THEN** the step SHALL be `continue-on-error: true` and the job SHALL NOT fail for that reason

#### Scenario: Job skips non-PR events

- **WHEN** the workflow triggers on a non-`pull_request` event
- **THEN** `docs-validation` SHALL be skipped, consistent with other substage 2B jobs

### Requirement: Spanish reference documentation for docs/changelog validation

`docs/learning/docs-changelog-validation.md` SHALL exist in Spanish as the canonical reference for this setup: the real
configs (`.config/.markdownlint.json`, `.config/.markdownlintignore`, `.config/.vale.ini`), the `docs:*` scripts, the
`lint-staged` and hook entries, the `docs-validation` job, and the phase-1 limitations of Vale with their follow-up.
It SHALL cite `docs/product/changelog.md` (not a non-existent root `CHANGELOG.md`). `docs/CONTEXT-CICD.md` §12.2
(quality and format table) SHALL list `markdownlint` and `vale` with their gate state.

#### Scenario: Doc matches the implementation

- **WHEN** `docs/learning/docs-changelog-validation.md` is read
- **THEN** every config file, script name and CI job it describes SHALL exist with the described behavior
- **AND** all changelog paths SHALL resolve to `docs/product/changelog.md`

#### Scenario: CI docs table updated

- **WHEN** `docs/CONTEXT-CICD.md` §12.2 is read
- **THEN** the quality table SHALL include `markdownlint` and `vale` with their config paths and gate state

#### Scenario: Doc validates clean

- **WHEN** `npm run docs:vale` runs after the change
- **THEN** `docs/learning/docs-changelog-validation.md` and `docs/CONTEXT-CICD.md` SHALL pass
- **AND** `npm run docs:check` SHALL not report violations attributable to those files

## REMOVED Requirements

### Requirement: Docs validation exists as an advisory gate

**Reason**: Promoted to a blocking gate by this change. Configuration moved from repo root to `.config/`; markdownlint is now blocking (no `continue-on-error`); the job is listed in `prebuild-quality-complete.needs`. Superseded by the ADDED "Markdown structure validation for docs and changelog", "Prose validation with Vale (phase 1 scope)" and "CI docs-validation job in the quality substage" requirements above. Vale remains advisory in phase 1 (its step keeps `continue-on-error: true`).

#### Scenario: Docs validation configuration exists

#### Scenario: Docs validation job is advisory

#### Scenario: Docs validation always reports

#### Scenario: Docs validation is not a blocking need

#### Scenario: Docs validation runs markdownlint and vale
