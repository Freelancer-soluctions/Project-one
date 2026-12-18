# Design - cd-stage9-aggregator-topology

## Decisiones

### D1. Conjunto de agregadores (5, no 4)

Stage 9 tiene 5 sub-cajas verificadas (§71): TESTING (UAT gate), PERFORMANCE (performance gate), GOVERNANCE
(approval + compliance archive), SECURITY (security gate), y COMPLETE (verdict raíz). Se añaden 5 modos y 5 jobs.
Esto replica la estructura de Stage 7 (testing/acceptance/security/complete) añadiendo performance, que en Stage 9
es una sub-caja propia.

### D2. Mapeo de jobs por agregador

- `stage9-testing`: `cd-stage9-acceptance-verification` (gate), `cd-stage9-evidence-archive` (archive).
- `stage9-performance`: jobs de performance del candidato (soak/stress, Lighthouse budget) — hoy consumidos desde Stage 8.
- `stage9-governance`: `cd-stage9-approval-workflow-dispatch`, `cd-stage9-waiver-expiry`, compliance evidence archive.
- `stage9-security`: `cd-stage9-security-gate`, `cd-stage9-policy-waf-ingress`.
- `stage9-complete`: los cuatro anteriores.

### D3. Ningún skip autorizado

Igual que Stage 7 (`stage7-testing/acceptance/security/complete` con `new Set()` vacío): ningún job de Stage 9 puede
marcarse como skip sin romper el agregador (exit 1). Esto es intencional: Stage 9 es el gate final antes de deploy a
producción.

### D4. Step de verdict

Idéntico al de los agregadores de Stage 7: un step shell que sale 1 si `contains(needs.*.result, 'failure')` o
`'cancelled'`, y sale 0 en caso contrario reportando éxito o skip.

### D5. timeout-minutes: 5

Jobs de un solo step; replicar el patrón de los agregadores de Stage 7 (no el de prebuild, que carece de timeout).

### D6. Enganche al raíz

`stage9-complete` se añade a `deploy-complete.needs` (o equivalente raíz del deploy) junto a los agregadores de Stage 8,
de forma que el deploy a producción no proceda si algún gate de Stage 9 falla.

## Archivos afectados

- `scripts/ci/stage-aggregator-verdict.mjs` (modos + help text + JSDoc).
- `scripts/ci/stage-aggregator-verdict.test.mjs` (casos para los 5 modos).
- `.github/workflows/deploy.yml` (5 jobs nuevos en región STAGE 9 AGGREGATORS + enganche al raíz).
- `docs/CONTEXT-CICD.md`, `docs/ci-cd/ci-cd-pipeline-empresarial.md`.
