# Tasks

## 1. Budget check implementation

- [ ] 1.1 Create `governance-ci-budget-check` job in `.github/workflows/deploy.yml` (Stage 7)
- [ ] 1.2 Implement repo visibility detection (public vs private) via `github.repository_visibility` or API
- [ ] 1.3 Implement data source: GitHub Actions API for job durations and monthly accumulated usage
- [ ] 1.4 Implement minute rounding (round up to nearest minute)
- [ ] 1.5 Implement threshold check for private repos ($12/mes, ~2.000 min)
- [ ] 1.6 Implement pass-through for public repos (exit 0)
- [ ] 1.7 Implement preventive gate: block before expensive job runs if budget already exhausted

## 2. Verification

- [ ] 3.1 Run `openspec validate ci-stage7-ci-budget-guard` and verify all artifacts pass
- [ ] 3.2 Test in public repo (should pass automatically)
- [ ] 3.3 Test threshold logic with simulated private repo scenario
- [ ] 3.4 Test preventive gate: verify job blocks before regression when budget exhausted
- [ ] 2.4 Document mitigation: condition of re-evaluation if repo changes from public to private
