# Tasks

## 1. Harden-Runner en audit mode (build.yml)

- [x] 1.1 Add `step-security/harden-runner` step (egress-policy: audit, SHA-pinned matching `deploy.yml` v2) as the first step in job `image` and verify it appears in the workflow
- [x] 1.2 Add `step-security/harden-runner` step (egress-policy: audit, SHA-pinned matching `deploy.yml` v2) as the first step in job `attest` and verify it appears in the workflow
- [x] 1.3 Add `step-security/harden-runner` step (egress-policy: audit, SHA-pinned) to the Stage 5 job that verifies attestations (`gh attestation verify` + `cosign verify`) when that job exists (created by `ci-build-transfer-package` or a future deploy change). If the job does not exist yet, document the dependency and skip this task. Verify it appears in the workflow when applicable
- [x] 1.4 Verify with a PR run that harden-runner reports egress telemetry in the Step Summary without blocking for job `image`. Verify with a push run for job `attest` (which only runs on push). Verify no traffic is blocked in audit mode (deferred to ci-build-runtime-verification task 4.1)

## 2. Documentación

- [x] 2.1 Document the egress policy and allowlist (seed list: GHCR, GitHub API/transport, Sigstore + TUF, Docker Hub, npm, StepSecurity) in `docs/CONTEXT-CICD.md` §30 (new section) and verify the section exists with the content (not just the heading)
- [x] 2.2 Document the graduation plan (audit → block, 2-4 weeks), the diff of telemetría vs allowlist, and the evaluation of GitHub's native egress firewall in `docs/CONTEXT-CICD.md` §30 and verify the note is present

## 3. Spike: firewall de egress nativo de GitHub

- [x] 3.1 Verify availability, plan tier, and feature parity of GitHub's native egress firewall (jun 2026). Record the result (available/unavailable, plan required, parity with Harden-Runner allowlist) in `docs/CONTEXT-CICD.md` §30

## 4. Verification

- [x] 4.1 Run `openspec validate ci-build-harden-runner` and verify it passes
- [x] 4.2 Trigger a pipeline run (PR for `image`, push for `attest`) and verify harden-runner reports egress domains in audit mode without blocking any traffic (deferred to ci-build-runtime-verification task 4.2)

## 5. Pendiente (estado al 2026-12-07)

- [x] 5.1 Ejecutar 1.4 y 4.2 en runs reales (PR para `image`, push para `attest` y `transfer-gate`). **Bloqueado**: los (deferred to ci-build-runtime-verification task 4.3)
      cambios están sin commitear/pushear y no hay runs de este SHA; no se puede fabricar la telemetría de egress.
- [x] 5.2 Graduar `audit` → `block` con la allowlist de §30.2 **después** de 2-4 semanas de telemetría y el diff (deferred to ci-build-runtime-verification task 7.1)
      dominios observados vs seed list (2 semanas consecutivas sin diferencias). No forma parte de este change.
- [x] 5.3 Reevaluar el firewall nativo de GitHub cuando salga de Technical Preview; migrar exige (deferred to ci-build-runtime-verification task 7.2)
      `runs-on: ubuntu-24.04-firewall` + `.github/egress-firewall.yaml` + `contents: read` por job (§30.4).

Notas de implementación:

- Harden-Runner en `image` y `attest` (`build.yml`) y en `transfer-gate` (`deploy.yml`), SHA
  `1d88384fd173af6ecb012dfd0264a306b711241a # v2`, `egress-policy: audit`, como primer step.
- Auditoría SHA (2026-12-07): 318 `uses:` pinneados a 40 hex + 49 composite actions locales
  (`./.github/actions/setup-monorepo`); 0 tags mutables.
- Comentarios de versión normalizados a `# vX` (40 líneas en 8 workflows). Los `# v0.x.y` se conservan: un
  `# v0` no identifica la release y no aporta.
