# Tasks

## 1. Budget check implementation

- [x] 1.1 Create governance-ci-budget-check job in deploy.yml Stage 7 — añadido (checkout + `node scripts/ci/ci-budget-guard.mjs`, `actions: read`).
- [x] 1.2 Implement repo visibility detection public vs private — `detectRepoVisibility` vía `GET /repos/{owner}/{repo}` (fallback `private`), override `REPO_VISIBILITY`.
- [x] 1.3 Implement data source GitHub Actions API — billing org/user (`total_minutes_used`) + timing helpers; override `USAGE_MINUTES`; fail-closed si falla.
- [x] 1.4 Implement minute rounding — `roundUpMinutes` / `billableMinutesFromMs` (3.2 min → 4 min).
- [x] 1.5 Implement threshold check for private repos — `$12/mes`, `$0.006/min`, `2000 min/mes`; bloquea si `used + planned > 2000`.
- [x] 1.6 Implement pass-through for public repos — salida 0 sin consultar billing.
- [x] 1.7 Implement preventive gate — `needs: [governance-ci-budget-check]` en `testing-e2e-regression` y `monitoring-synthetic-probe`; incluido en `stage7-testing-complete.needs` (agregador estricto).

## 2. Verification

- [x] 2.1 Run openspec validate — `openspec validate ci-stage7-ci-budget-guard --strict` verde.
- [x] 2.2 Test in public repo — pass-through verificado por unit test; ejecución real del workflow en repo público no disponible en este entorno.
- [x] 2.3 Test threshold logic with simulated private repo — `scripts/ci/ci-budget-guard.test.mjs` (umbral, agotamiento, exceso, API simulada, override).
- [x] 2.4 Test preventive gate — `testing-e2e-regression.needs` y `monitoring-synthetic-probe.needs` verificados por inspección/actionlint; test de agregador estricto.
- [x] 2.5 Document mitigation condition of re-evaluation — `docs/ci-cd/stage7-governance.md` §1 (repo privado/público, cambio de pricing, override de uso, reducción de jobs/presupuesto).
