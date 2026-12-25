# Spec Delta

## ADDED Requirements

### Requirement: Token consumption mitigation for automated PR review

The `opencode-review.yml` workflow SHALL minimize token consumption by only triggering on PRs with code changes,
skipping documentation-only changes, and allowing manual opt-out.

#### Scenario: Review triggers only on code changes

- **WHEN** a PR is opened or marked ready for review
- **AND** the PR includes changes to `apps/**`, `scripts/**`, `eslint.config.js`, or `.github/workflows/**`
- **THEN** the opencode review workflow runs and posts a review comment

#### Scenario: Review skips documentation-only changes

- **WHEN** a PR only changes files under `docs/**`, `openspec/**`, or `*.md`
- **THEN** the opencode review workflow does NOT run
- **AND** no tokens are consumed

#### Scenario: Review triggers only on opened/ready_for_review

- **WHEN** a developer pushes additional commits to an open PR (synchronize event)
- **THEN** the opencode review workflow does NOT re-run
- **AND** the original review comment remains visible

#### Scenario: Manual opt-out via label

- **WHEN** a PR has the label `skip-ai-review`
- **THEN** the opencode review workflow does NOT run
- **AND** no tokens are consumed

#### Scenario: Concurrency cancels previous runs

- **WHEN** a new run is triggered for the same PR number
- **THEN** the previous run (if still in progress) is cancelled
- **AND** only the latest run completes
