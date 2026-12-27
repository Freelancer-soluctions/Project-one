# Proposal

## Why

El aggregator `scripts/ci/stage-aggregator-verdict.mjs` aún no conoce ningún modo `stage9-*`. Todos los changes
abiertos de Stage 9 (`cd-stage9-evidence-archive`, `cd-stage9-waiver-expiry`, `cd-stage9-approval-workflow-dispatch`,
`cd-stage9-security-gate`, `cd-stage9-policy-waf-ingress`) declaran el aggregator como "a crear, dueño: …", lo que
deja ambigua la topología y bloquea la implementación de la caja Stage 9 verificada (§23.3 / §71).

Sin este change, cada gate de Stage 9 no tiene un verdict agregado (`stage9-testing`, `stage9-performance`,
`stage9-governance`, `stage9-security`, `stage9-complete`) y no puede engancharse al `stage9-complete` ni al
agregador raíz.

## What Changes

- Añadir los modos `stage9-testing`, `stage9-performance`, `stage9-governance`, `stage9-security` y
  `stage9-complete` a `scripts/ci/stage-aggregator-verdict.mjs`, siguiendo el patrón de los agregadores de Stage 7
  (`stage7-testing`, `stage7-acceptance`, `stage7-security`, `stage7-complete`).
- Declarar el conjunto de jobs que cada agregador consume (ver design.md).
- Añadir los jobs agregadores correspondientes en `.github/workflows/deploy.yml` (región `STAGE 9 AGGREGATORS`),
  con `if: ${{ always() }}`, `timeout-minutes: 5`, y el mismo step de verdict que los agregadores de Stage 7.
- Enganchar `stage9-complete` al agregador raíz del pipeline de deploy.
- Documentar la topología en `docs/CONTEXT-CICD.md` §3.3 y en `docs/ci-cd/ci-cd-pipeline-empresarial.md` §71.3.

## Capabilities

### New Capabilities

- `cd-stage9-aggregator-topology`: topología de agregadores de Stage 9 (5 modos + jobs + enganche al raíz).

### Modified Capabilities

- `scripts/ci/stage-aggregator-verdict.mjs` (nuevos modos).
- `.github/workflows/deploy.yml` (nuevos jobs agregadores).

## Impact

- Affected scripts: `scripts/ci/stage-aggregator-verdict.mjs` + su test.
- Affected workflows: `.github/workflows/deploy.yml`.
- Affected docs: `docs/CONTEXT-CICD.md`, `docs/ci-cd/ci-cd-pipeline-empresarial.md`.
- Agregadores: `stage9-testing`, `stage9-performance`, `stage9-governance`, `stage9-security`, `stage9-complete`.

## Non-goals

- No implementa los gates individuales (evidence archive, waiver expiry, acceptance verification, approval, security,
  waf) — son changes separados.
- No añade required contexts al ruleset (los agregadores de Stage 9 son verdicts, no required checks individuales).

## Riesgos

- Un `needs` que apunte a un job inexistente invalida todo el workflow. Mitigación: verificar con `actionlint` y con el
  test del aggregator antes de commitear.
- Ciclos en el DAG. Mitigación: topological read manual + actionlint.

## Dependencias

- Debe aterrizar antes que `cd-stage9-acceptance-verification` (que escribe en `stage9-testing`).
- Independiente de `cd-stage9-evidence-archive`, `cd-stage9-waiver-expiry`, `cd-stage9-approval-workflow-dispatch`.
