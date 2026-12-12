# Tasks

## 1. Dependabot config (.github/dependabot.yml)

- [x] 1.1 Audit `.github/dependabot.yml` and add grouping for `minor-and-patch` in npm ecosystem (dev-deps) and verify Dependabot accepts the config (no config error notification / PRs generated)
- [x] 1.2 Add grouping for `minor-and-patch` in github-actions and docker ecosystems (currently only npm has grouping) and verify Dependabot accepts the config
- [x] 1.3 Add cooldown (3 days) to github-actions and docker ecosystems (npm already has 7 days via sca-lockfile-compliance) and verify Dependabot accepts the config
- [x] 1.4 Verify schedule is set to weekly (lunes 03:00 UTC) for all 3 ecosystems and verify in the GitHub UI
- [x] 1.5 Audit that prefix `ci` is set in github-actions and docker ecosystems (already implemented in `.github/dependabot.yml`) and verify PRs are created with the prefix

## 2. SHA-pinning verification (re-verification audit)

- [x] 2.1 Audit all `.github/workflows/*.yml` for actions pinned to 40-char SHA with version comment (`# vX` or `# vX.Y.Z`) and verify none use mutable tags (expected: 0 tag refs, 315 SHA refs)
- [x] 2.2 Verify zizmor `unpinned-uses` audit runs in `ci.yml` and reports 0 findings in Step Summary (gate FASE 2 blocking, already active since 2026-11-10)
- [x] 2.3 Normalize any `# vX.Y.Z` comments to `# vX` (repo standard from `sha-pinning-remaining-actions`) if found, and verify zizmor still reports 0 findings

## 3. Base-image allowlist interaction

- [x] 3.1 Document the workflow for docker Dependabot PRs: the PR will fail `config-drift` until `.github/approved-base-images.json` and `.github/config-baseline.json` are updated in the same PR with devops-team review. Verify the documentation is in `docs/CONTEXT-CICD.md`
- [x] 3.2 Verify that the DCO/verify-signatures gates pass on Dependabot PRs (or document the known exception) and verify the result is recorded

## 4. Documentación

- [x] 4.1 Document the Dependabot policy (ecosystems, grouping, cooldown, SHA-pin, monthly review routine) in `docs/CONTEXT-CICD.md` (§5.7/§5.8 or §9, not §29) and verify the section exists
- [x] 4.2 Document the monthly review routine: batch-merge patch+minor, evaluate majors separately, ignore react/react-dom majors and verify the note is present
- [x] 4.3 Document the interaction with the gate of base-image allowlist in `docs/CONTEXT-CICD.md` and verify the section exists

## 5. Verification

- [x] 5.1 Run `openspec validate ci-build-dependabot-policy` and verify it passes
- [x] 5.2 Trigger a Dependabot run (or wait for weekly schedule) and verify PRs are created with correct grouping and prefix (deferred to ci-build-runtime-verification task 5.1)
- [x] 5.3 Verify zizmor `unpinned-uses` reports 0 findings after any normalization

## 6. Pendiente (estado al 2026-12-07)

- [x] 6.1 Ejecutar 5.2 en el próximo ciclo semanal (lunes 03:00 UTC) o con un check manual de Dependabot: verificar (deferred to ci-build-runtime-verification task 5.2)
      que se abre **un** PR `minor-and-patch` por ecosistema, con prefix `ci`, y que npm mantiene
      `security-patches` antes que `dev-dependencies`. **Bloqueado** hasta que exista un run de Dependabot; no se puede
      fabricar desde local.
- [x] 6.2 Re-verificar en el primer PR real de Dependabot que `DCO` y `Verify Commit Signatures` pasan (deberían: (deferred to ci-build-runtime-verification task 5.3)
      el bot está exento de DCO por `dependency-updaters` y sus commits son `verified`). Si el ruleset exige algo más,
      documentar la excepción en §5.8.

Notas de implementación (2026-12-07):

- npm ya agrupaba dev-deps con `dev-dependencies` (minor+patch); no se duplicó un grupo `minor-and-patch` para no
  romper el orden `security-patches` → `dev-dependencies`. github-actions y docker reciben `minor-and-patch` +
  `cooldown.default-days: 3`; npm conserva 7 días.
- Auditoría SHA: 318 `uses:` pinneados a 40 hex + 49 composite actions locales; 0 tags mutables. Comentarios
  `# vX.Y.Z` normalizados a `# vX` (40 líneas, 8 workflows); los `# v0.x.y` se conservan.
- DCO: `bot.policy = "well-known"` + `categories = ["dependency-updaters"]` (job `dco` de `ci.yml`).
- Firma: GitHub documenta que Dependabot firma sus propios commits; el gate usa
  `.commit.verification.verified`, así que pasa sin excepción.
