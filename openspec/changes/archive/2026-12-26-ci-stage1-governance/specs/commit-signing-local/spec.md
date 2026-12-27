# Spec Delta

## ADDED Requirements

### Requirement: Local commit signing defense-in-depth warning

The local commit workflow SHALL verify that `commit.gpgsign` is configured to `true` before creating a commit,
and SHALL emit a visible warning (fail-open, non-blocking) if it is not, so that developers on new clones or
fresh environments are alerted early instead of discovering the gap only at push time.

#### Scenario: commit.gpgsign is true

- **WHEN** a developer runs `git commit` on a clone where `commit.gpgsign` is configured to `true`
- **THEN** the `prepare-commit-msg` hook (or pre-commit) proceeds without warning
- **AND** the commit is signed with the configured SSH ed25519 key

#### Scenario: commit.gpgsign is not true

- **WHEN** a developer runs `git commit` on a clone where `commit.gpgsign` is NOT `true` (unset, `false`, or
  misconfigured)
- **THEN** the hook emits a visible warning to stderr advising the developer to run
  `git config commit.gpgsign true` and `git config gpg.format ssh`
- **AND** the commit proceeds (fail-open: the hook does NOT block the commit)
- **AND** the warning includes a reference to `docs/learning/ci-cd/05b-commit-signing.md` for setup

#### Scenario: commit.gpgsign check degrades gracefully

- **WHEN** `git config --get commit.gpgsign` fails or returns an unexpected value (e.g., empty, `auto`)
- **THEN** the hook emits the same visible warning
- **AND** the commit proceeds (fail-open)
- **AND** no error is propagated that would block the commit or abort under `set -e`
