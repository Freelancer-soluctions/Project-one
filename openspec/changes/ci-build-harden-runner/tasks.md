# Tasks

## 1. Harden-Runner en audit mode (build.yml)

- [ ] 1.1 Add `step-security/harden-runner` step (egress-policy: audit) as the first step in job `image` and verify it appears in the workflow
- [ ] 1.2 Add `step-security/harden-runner` step (egress-policy: audit) as the first step in job `attest` and verify it appears in the workflow
- [ ] 1.3 Add `step-security/harden-runner` step (egress-policy: audit) as the first step in the Stage 5 job that publishes/signs and verify it appears in the workflow
- [ ] 1.4 Verify with a PR run that harden-runner reports egress telemetry in the Step Summary without blocking

## 2. Documentación

- [ ] 2.1 Document the egress policy and allowlist of permitted domains in `docs/CONTEXT-CICD.md` §29 and verify the section exists
- [ ] 2.2 Document the graduation plan (audit → block, 2-4 weeks) and the evaluation of GitHub's native egress firewall in `docs/CONTEXT-CICD.md` §29 and verify the note is present

## 3. Verification

- [ ] 3.1 Run `openspec validate ci-build-harden-runner` and verify it passes
- [ ] 3.2 Trigger a pipeline run and verify harden-runner reports egress domains in audit mode without blocking any traffic
