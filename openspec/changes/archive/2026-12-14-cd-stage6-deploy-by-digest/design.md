# Design: cd-stage6-deploy-by-digest

## ADR-1: platformDigest, not indexDigest

**Decision:** Deploy digest = `platformDigest` from `digest-manifest.json` (linux/amd64 platform manifest), never `indexDigest`.

**Rationale:** ECS pulls from ECR, which receives only the platform manifest via `docker load` + `docker push`. The index digest (with attestations) does not exist in ECR.

## ADR-2: Config-digest binding (not full manifest digest)

**Decision:** Compare `config.digest` (tarConfigDigest from digest-manifest) across the docker load+push boundary, not the full manifest digest. Full manifest digests differ between GHCR (OCI media type, with attestations) and ECR (Docker schema2, without attestations) due to media-type conversion, so manifest-to-manifest equality is infeasible. Config blob digest survives the conversion (Stage 5 precedent: published-digest-verify). The deployed image still references the ECR-reported manifest digest (PUSHED_DIGEST) for ECS pulls.

**Rationale:** Config digest identifies the image content. Manifest digest identifies the manifest envelope, which changes media type across registries. Comparing config digests proves the same image content without being defeated by media-type conversion.

## ADR-3: Transfer-gate verification

**Decision:** Transfer-gate verifies platform digest matches between build and registry before promotion. Fail-closed on mismatch.

**Rationale:** Prevents deploying an unverified or tampered image. The gate is the last checkpoint before the artifact enters the delivery pipeline.

## Threat Model

| Threat                               | Mitigation                                                            |
| ------------------------------------ | --------------------------------------------------------------------- |
| Platform vs index manifest confusion | Explicit `platformDigest` selection + manifest-to-manifest comparison |
| ECR receives wrong manifest          | Fail-closed transfer-gate                                             |
| Tampered image in registry           | Digest equality verification                                          |

## Rollback Plan

- Revert to previous digest; no data loss (immutable artifacts).
