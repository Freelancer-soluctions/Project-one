# Tasks

## 1. Defense-in-depth: commit.gpgsign check (G-CS-1)

- [x] 1.1 Add a check in `.husky/prepare-commit-msg` that verifies `commit.gpgsign` is `true` via `git config --get commit.gpgsign` and emits a visible warning (stderr) with setup instructions if not. The check MUST be fail-open (guarded assignment `|| gpgsign=""`) so it never blocks the commit under `set -e`. Verify by running `git commit --allow-empty -m "test: gpgsign check"` on a clone with `commit.gpgsign=true` (no warning) and on one with it unset (warning visible).
- [x] 1.2 Ensure the warning references `docs/learning/ci-cd/05b-commit-signing.md` for setup steps and includes the commands `git config commit.gpgsign true` and `git config gpg.format ssh`. Verify by inspecting the warning output text.

## 2. opencode-review.yml Mitigations (G-CR-1, G-CR-2)

- [x] 2.1 Update `.github/workflows/opencode-review.yml` trigger to `on: pull_request: types: [opened, ready_for_review]` with `paths` filter for code changes and `paths-ignore` for docs/openspec/markdown. Verify by opening a PR with only docs changes (workflow should not trigger).
- [x] 2.2 Add `skip-ai-review` label condition: `if: !contains(github.event.pull_request.labels.*.name, 'skip-ai-review')`. Verify by adding the label to a PR and confirming the workflow doesn't run.
- [x] 2.3 Verify `continue-on-error: true` is maintained (advisory, not blocking) and document why in a code comment.

## 3. pr-metadata-complete Aggregator (G-CR-5)

- [x] 3.1 Add job `pr-metadata-complete` to `.github/workflows/pr-metadata.yml` with `needs: [pr-title-lint, pr-body-lint]`, `if: always()`, and a step that checks `contains(needs.*.result, 'failure')` and `contains(needs.*.result, 'cancelled')`. Name: `Governance: PR Metadata Complete`. Verify the job reports success when both dependencies succeed.
- [x] 3.2 Ensure the aggregator handles `merge_group` events correctly (pr-title-lint is skipped in merge_group; the aggregator should not fail-closed on authorized skip). Verify by running in merge_group context.
- [x] 3.3 Document in a code comment why the aggregator exists (consolidate title+body into one required check, following ci-complete pattern).

## 4. Verification

- [x] 4.1 Run `openspec validate ci-stage1-governance --strict` and confirm no errors.
- [x] 4.2 Test the hook manually: temporarily unset `commit.gpgsign` (`git config --unset commit.gpgsign`), make a commit, confirm warning appears and commit succeeds. Restore config. Verify commit is still signed (or not, as expected in the unset case).
