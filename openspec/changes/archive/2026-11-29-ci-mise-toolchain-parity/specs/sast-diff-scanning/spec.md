# sast-diff-scanning Specification (delta: ci-mise-toolchain-parity)

## MODIFIED Requirements

### Requirement: Single pinned Semgrep version

The Semgrep version SHALL be pinned and defined exactly once in the repository, as the `"pipx:semgrep"` entry of
`mise.toml`, and locked with checksums in `mise.lock`. The shared script SHALL read that pin at runtime and SHALL
use it for the `pre-push` hook, the CI `sast` job and the full-scan script. A floating tag (`latest`) SHALL NOT be
used for any scan. Semgrep SHALL run natively through Mise (`mise exec -- semgrep`); no Docker image is involved.

#### Scenario: One source of truth for the version

- **WHEN** the Semgrep version is searched across the repository
- **THEN** it appears once as the pin in `mise.toml`, and the script reads it from there
- **AND** no hook, workflow or script references `semgrep/semgrep` or `semgrep/semgrep:latest`

#### Scenario: Local and CI scan the same version

- **WHEN** the hook and the CI job run the scan
- **THEN** both invoke the Semgrep version resolved from `mise.lock`, so the same rules produce the same findings

#### Scenario: Installed version differs from the pin

- **WHEN** the Semgrep binary reports a version different from the `mise.toml` pin
- **THEN** the scan is classified as a broken tool (not a finding)
- **AND** the output names both versions and the remediation `mise install --locked`

### Requirement: Local mode fails open on tool failure

In local mode, a broken tool (Semgrep not installed through Mise, version mismatch, timeout, no network) SHALL NOT
block the push: the script SHALL print a visible warning stating that no scan ran and why, and SHALL exit
successfully.

#### Scenario: Docker is unavailable

- **WHEN** the scan runtime is unavailable (the title is kept from the previous spec: Semgrep no longer uses Docker, so this covers any broken runtime, including Semgrep missing from the pinned toolchain)
- **THEN** the push proceeds
- **AND** a visible warning states that the SAST scan could not run and names `mise install --locked` as the remediation

#### Scenario: Rules cannot be fetched

- **WHEN** pack resolution fails because the network is unavailable
- **THEN** the same fail-open behaviour applies with its own reason in the warning

### Requirement: Portability across Windows and ubuntu

The script SHALL run unmodified on Windows (Git Bash / MSYS2) and on the ubuntu CI runner, relying only on Node and
Mise invocations valid on both platforms. It SHALL NOT depend on PowerShell or Docker.

#### Scenario: Node script on the CI runner

- **WHEN** the `sast` job runs on `ubuntu-latest`
- **THEN** `node scripts/sast-diff.mjs` executes after `mise install --locked`, without a shell-specific shim

#### Scenario: Same script on Windows

- **WHEN** the pre-push hook runs on Windows
- **THEN** the same file executes and produces the same verdict for the same diff

### Requirement: Deliberate exception for the on-demand full scan

`scripts/security/semgrep.ps1` (invoked through `npm run sast:semgrep:full`) SHALL be preserved as a deliberate,
documented exception to the single-rule-source rule: it keeps its individual `r/...` rule list for on-demand
full-repository scans. That file SHALL be deduplicated (no repeated `--config`) and SHALL run Semgrep through Mise at
the same pinned version as the shared script. Hook and CI SHALL NOT use that rule list.

#### Scenario: Full scan stays available and deduplicated

- **WHEN** `npm run sast:semgrep:full` is executed
- **THEN** it scans the repository with the individual `r/...` rules and no repeated `--config` entry
- **AND** it runs `mise exec -- semgrep` at the pinned version instead of `latest` or a Docker image

#### Scenario: The exception is documented, not implicit

- **WHEN** a reader looks for the SAST rule policy
- **THEN** the documentation states that hook and CI use the packs defined in the shared script
- **AND** it states that the on-demand full scan is the documented exception and why

### Requirement: Observable skips and escalations

Every skipped scan (dirty working tree, language scope, broken tool) SHALL produce a visible notice stating that no
scan ran and why. No path SHALL silently report success as if a scan had been performed.

#### Scenario: No silent success

- **WHEN** a scan is skipped for any documented reason
- **THEN** the output states that no scan ran and which reason applied

#### Scenario: Broken-tool warning includes remediation

- **WHEN** the skip is caused by a broken tool
- **THEN** the warning names the missing capability (for example Semgrep through Mise) so the developer can restore the local gate
