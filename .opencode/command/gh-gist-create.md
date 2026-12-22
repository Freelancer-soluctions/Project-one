---
description: Create a GitHub gist from files
---

Create a GitHub gist from one or more files using the `gh` CLI.

> **Executed by the principal.** Run this command directly — there is no delegation step. Signing rules do not apply (gists are not commits).

Optional context for the gist description: `$ARGUMENTS`

Rules:

- Before ANY operation, verify the current branch and repository state:
  - Run `git status --short`.
  - Do not create gists containing secrets, credentials, `.env` files, or private keys. If a staged/changed file looks sensitive, STOP and report.

- Inspect the files to share:
  - If `$ARGUMENTS` names files, use those.
  - Otherwise, use the files the user indicates or the most recently changed files.

- Create the gist:
  - Default: secret gist (`gh gist create <files> --desc "<description>"`).
  - Public gist only if the user explicitly asks (`--public`).
  - For multiple files, pass them all in one command: `gh gist create file1 file2 --desc "..."`.

- Report the result:
  - Gist URL
  - Files included
  - Visibility (secret/public)

- Do NOT push repository changes. Gists are independent of the repo's git history.
- Do NOT include files larger than 1 MB or binary files unless explicitly requested.
- If `gh` is not authenticated, report the error and stop (do not retry).

Flow:

1. Verify `gh auth status` succeeds; otherwise stop and report.
2. Determine the file list (from `$ARGUMENTS` or user input).
3. Sanity-check each file for secrets (grep for `password`, `secret`, `token`, `api_key`, private key headers). If found, STOP and report.
4. Run `gh gist create <files> --desc "<desc>"` (add `--public` only if requested).
5. Report the gist URL and included files.
