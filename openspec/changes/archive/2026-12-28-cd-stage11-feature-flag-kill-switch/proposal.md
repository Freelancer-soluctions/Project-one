# Proposal

## Why

Stage 11 needs a feature-flag kill-switch at zero cost. LaunchDarkly Developer is free forever (no card, 1 project, 3 envs, 5 service connections) and Unleash OSS is free self-hosted (1 project, 2 envs, 5k flags). Kill-switch acts without redeploy; fail-closed default if flag service is unreachable.

## What Changes

- Provision free feature-flag capability (LaunchDarkly Developer OR Unleash OSS).
- Implement server-side gating with fail-closed default.
- Restrict permissions + audit logging.
- Document growth limits (LD: 5 conns / 1K MAU; upgrade plan).

## Capabilities

### New Capabilities

- `cd-stage11-feature-flag-kill-switch`: Free feature-flag kill-switch (Stage 11).

### Modified Capabilities

- (none)

## Impact

- Affected code: apps/server (gating), apps/client (evaluation).
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md §23.3.

## Non-goals

- Paid tiers beyond free limits.
- Complex experimentation (beyond kill-switch).

## Riesgos

- LD growth limits (5 conns) → upgrade plan needed.
- Unleash OSS AGPL-3.0 v8+ → license review if modified/served.
- Flag service outage → fail-closed default.

## Dependencias

- (none — standalone; informs deploy strategy)

## Veredicto blocking/advisory

- **BLOCKING** (cond. si flags en prod): kill-switch must exist and work if flags gate production paths.
