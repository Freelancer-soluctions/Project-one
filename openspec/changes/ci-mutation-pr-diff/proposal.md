# Proposal

## Why

PR diff-scoped mutation testing: `--mutate file:lines` del diff + `--incremental --force`, 3-8 min, advisory. Canal principal de retroalimentación (Mercado Libre pattern). Nunca full sweep en PR.

## What Changes

- PR diff-scoped mutation run (`--mutate file:lines` from diff + `--incremental --force`).
- Advisory (never merge gate); max N survivors commented.
- Event `pull_request`, no secrets.

## Capabilities

### New Capabilities

- `ci-mutation-pr-diff`: PR diff-scoped mutation testing (advisory).

### Modified Capabilities

- (none)

## Impact

- Affected workflows: PR workflow.
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md §23.3.

## Non-goals

- Full sweep on PR.
- Merge gate.

## Riesgos

- Noisy on first adoption; promote to blocking only after baseline stabilizes.

## Dependencias

- `ci-mutation-testing`

## Veredicto blocking/advisory

- **ADVISORY**: demasiado ruidoso en adopción inicial.
