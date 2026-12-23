# Tasks - ci-mutation-pr-diff

## 1. Setup

- [x] 1.1 Implement PR diff extraction (merge-base, fetch-depth 0, multi-hunk ranges) → `--mutate file:lines`
- [x] 1.2 Wire `--incremental --force` run in PR workflow (advisory)
- [x] 1.3 Cap survivors reported (max N) via PR comment or job summary
- [x] 1.4 Add `pull-requests: write` permission
- [x] 1.5 Handle empty mutate set (skip gracefully)
- [x] 1.6 Isolate incremental cache key from nightly (avoid cache poisoning)

## 2. Verificación

- [x] 2.1 Run openspec validate ci-mutation-pr-diff --strict
- [x] 2.2 Update docs/traceability/ci-mutation-pr-diff.md
- [ ] 2.3 Validate duration (3-8 min) in staging PR — pendiente: requiere un PR real en staging para medir duración; no ejecutado en este entorno (`unverified`; timeout del job 15 min)
