---
description: Group changes into Conventional Commits
---

Group all current changes into meaningful Conventional Commits.

> **Executed by the principal.** Run this command directly — there is no `@git-manager` delegation step. Signing (`-S`) and DCO sign-off (`-s`) rules below still apply unchanged.

Optional context for commit messages: `$ARGUMENTS`

Rules:

- This command does NOT push. Never run `git push` (or any push) as part of this flow. Pushing belongs to `/push-pr`.

- Before ANY git operation, verify the current branch:
  - Run `git branch --show-current`.
  - If the current branch is `main`, STOP immediately and report that commits must not be created directly on `main`. Do not stage or commit anything.
  - Otherwise proceed on the current branch.

- First inspect the full repository state:
  - `git status --short`
  - `git diff --stat`
  - `git diff`
  - `git log --oneline -10`

- Identify related file groups by intent.
- Create multiple commits when there are independent changes.
- Do not mix unrelated changes in the same commit.

- Follow the Conventional Commits specification:
  - `type(scope): description`

- Allowed types:
  - feat
  - fix
  - refactor
  - docs
  - test
  - chore
  - build
  - ci
  - perf
  - style
  - revert

- If `$ARGUMENTS` is not empty, use it as additional context when appropriate.

- Respect existing repository security mechanisms such as:
  - git hooks
  - semgrep
  - .gitignore
  - secret scanners

- Do not bypass repository protections.
- Do not revert existing changes.
- Do not use `--no-verify`.
- Do not amend commits.
- ALWAYS sign every commit with `git commit -S` — this repo enforces signed
  commits (ruleset required_signatures). Plain `git commit` is forbidden.
- ALWAYS add the DCO sign-off with `-s` (`git commit -S -s`) so every
  non-merge commit includes a `Signed-off-by: Name <email>` trailer matching
  the KineticCafe DCO format enforced in CI (case-sensitive `Signed-off-by:`,
  trailer identity matching the author/committer). `-s` is NON-OPTIONAL:
  `commit.signoff` is not a git variable and injects no trailer (the
  `.husky/prepare-commit-msg` hook is the auto-signoff layer, not a substitute
  for `-s` in contexts without local hooks). Plain
  `git commit -S` (without `-s`) is forbidden. See `docs/CONTEXT-CICD.md`
  §10.4/§10.5 for the local DCO layers.
- If signing fails because the SSH agent has no key loaded (`ssh-add -l`
  fails or passphrase prompt in non-interactive shell), do NOT fall back to
  unsigned commits: leave changes staged and output the exact
  `git commit -S -s -m "..."` commands for the user to run interactively.

Flow:

1. Show the proposed commit plan with files grouped by Conventional Commit intent.
2. If grouping is clear, continue automatically.
3. If there is real ambiguity, ask before committing.
4. For each group:
   - Add only the files for that group using:
     `git add <files>`
   - Create the signed, DCO-signed commit using Conventional Commit format:
     `git commit -S -s -m "type(scope): description"`
5. When finished, summarize the commits created (with hashes and signature
   status).
