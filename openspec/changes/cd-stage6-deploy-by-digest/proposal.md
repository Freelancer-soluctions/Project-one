# Change: cd-stage6-deploy-by-digest

## Why

Stage 6 requires that deployment always references the image by digest (`@sha256`), never by tag. Today the ECS task definition references `project-one-server:${GITHUB_SHA}` (a mutable tag) and the workflow pushes a `latest` tag. This breaks immutability and provenance verification: the gate verifies a digest but the deploy uses a tag.

## What Changes

- Change `register-task-definition` image reference from `repo:${GITHUB_SHA}` to `repo@sha256:<platformDigest>` in both `deploy-staging` and `deploy-production`.
- Remove the push and deploy of the `latest` tag (keep `:${GITHUB_SHA}` tag for traceability only).
- Add post-deploy verification: ECR has the digest → task-def revision in use matches → service stable (fail-closed).
- Document the digest-vs-index boundary: digest = `platformDigest` from `digest-manifest.json` (linux/amd64 manifest), **never** `indexDigest` (index with attestations). Comparison is manifest-to-manifest, fail-closed.

## Non-Goals (scope boundary)

- Re-enabling the workflow or concurrency changes (→ C1 `cd-stage6-pipeline-activation`).
- Adding `prisma migrate deploy` to staging (→ C3 `cd-stage6-db-migrations-staging`).
- Helm/ArgoCD manifest render (→ C6 `cd-stage6-manifest-render`).

## skip_specs

This change modifies the operational behavior of an existing workflow (how the ECR push is asserted and how
the task definition references the image), not a capability spec. There is no `cd-aws-deploy-pipeline` capability
under `openspec/specs/` to modify: Stage 6 is documented as a workflow change, and its behavioral contract lives in
`docs/ci-cd/stage-6-deploy-staging-adjusted.md`. `skip_specs: true` avoids inventing a capability whose only
traceability would be the workflow file itself.

## Impact

- Affected specs: none (workflow/operational change; see `skip_specs`)
- Affected code: `.github/workflows/deploy.yml` (`transfer-gate`, `ecr-push`, `deploy-staging`, `deploy-production`),
  `scripts/ci/deploy-digest-verify.mjs` (+ tests), docs listed in tasks §4
- Esfuerzo: **S** (small)
- Bloqueante para: C6

## Dependencies

- C1 (`cd-stage6-pipeline-activation`) — runtime prerequisite (workflow must be enabled).
- Stage 5 `transfer-gate` and `publish` jobs must export `platform-digest` and `image` as job outputs.

## Digest choice (acceptance criterion)

**Digest = `platformDigest` from `digest-manifest.json` (manifiesto linux/amd64), never `indexDigest`. Comparison manifest-to-manifest, fail-closed.** ECS pulls from ECR, which receives only the platform manifest via `docker load` + `docker push`. The index digest (with attestations) does not exist in ECR.
