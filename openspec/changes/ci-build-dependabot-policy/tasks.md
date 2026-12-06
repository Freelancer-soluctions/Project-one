# Tasks

## 1. Dependabot config (.github/dependabot.yml)

- [ ] 1.1 Audit `.github/dependabot.yml` and add grouping for `minor-and-patch` in npm ecosystem (dev-deps) and verify the config is valid YAML
- [ ] 1.2 Add grouping for `minor-and-patch` in github-actions and docker ecosystems (currently only npm has grouping) and verify the config is valid YAML
- [ ] 1.3 Add cooldown (3 days) to github-actions and docker ecosystems (npm already has 7 days via sca-lockfile-compliance) and verify Dependabot accepts the config
- [ ] 1.4 Verify schedule is set to weekly (lunes 03:00 UTC) for all 3 ecosystems and verify in the GitHub UI
- [ ] 1.5 Audit that prefix `ci` is set in github-actions and docker ecosystems (already implemented in `.github/dependabot.yml`) and verify PRs are created with the prefix

## 2. SHA-pinning verification

- [ ] 2.1 Audit all `.github/workflows/*.yml` for actions pinned to 40-char SHA with `# vX.Y.Z` comment and verify none use mutable tags
- [ ] 2.2 Fix any actions not SHA-pinned (update to SHA + comment) and verify zizmor `unpinned-uses` reports 0 findings
- [ ] 2.3 Verify zizmor `unpinned-uses` audit runs in `ci.yml` and reports findings in Step Summary

## 3. Documentación

- [ ] 3.1 Document the Dependabot policy (ecosystems, grouping, cooldown, SHA-pin, monthly review routine) in `docs/CONTEXT-CICD.md` §29 and verify the section exists
- [ ] 3.2 Document the monthly review routine: batch-merge patch+minor, evaluate majors separately, ignore react/react-dom majors and verify the note is present

## 4. Verification

- [ ] 4.1 Run `openspec validate ci-build-dependabot-policy` and verify it passes
- [ ] 4.2 Trigger a Dependabot run (or wait for weekly schedule) and verify PRs are created with correct grouping and prefix
- [ ] 4.3 Verify zizmor `unpinned-uses` reports 0 findings after SHA-pinning fixes
