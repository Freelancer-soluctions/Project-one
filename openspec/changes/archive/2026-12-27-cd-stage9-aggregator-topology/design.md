# Design - cd-stage9-aggregator-topology

## Decisiones

### D1. Conjunto de agregadores (5, no 4)

Stage 9 tiene 5 sub-cajas verificadas (§71): TESTING (UAT gate), PERFORMANCE (performance gate), GOVERNANCE
(approval + compliance archive), SECURITY (security gate), y COMPLETE (verdict raíz). Se añaden 5 modos y 5 jobs.
Esto replica la estructura de Stage 7 (testing/acceptance/security/complete) añadiendo performance, que en Stage 9
es una sub-caja propia.

### D2. Mapeo de jobs por agregador (solo jobs del mismo workflow `deploy.yml`)

Los agregadores de `deploy.yml` solo pueden hacer `needs:` a jobs del mismo workflow. Por eso:

- `stage9-testing`: `cd-stage9-acceptance-verification` (gate). `cd-stage9-evidence-archive` vive en
  `stage9-governance` (D2b) para evitar duplicar el archive en dos agregadores.
- `stage9-performance`: **transición vacua** hasta que Stage 8 aterrice en `deploy.yml` — `needs: []` (verdict
  trivialmente success). Jobs de performance del candidato (soak/stress, Lighthouse budget) son consumidos desde
  Stage 8; hasta que existan en-workflow, el agregador pasa vacío. Cuando Stage 8 aterrice, se añaden sus jobs
  aquí (change de seguimiento).
- `stage9-governance`: `cd-stage9-evidence-archive`, `cd-stage9-waiver-expiry`, `cd-stage9-approval-workflow-dispatch`
  **solo si** el approval gate se migra a `deploy.yml` (hoy vive en `stage9-approval-gate.yml`,
  `workflow_dispatch`). Mientras no migre, el approval dispatch se consume por referencia de artifact/run-id
  (input del gate) y no es miembro del `needs`. `stage9-complete` entonces falla solo si el gate de verificación
  o el archive fallan; el approval humano se verifica por separado en su workflow.
- `stage9-security`: `cd-stage9-security-gate`, `cd-stage9-policy-waf-ingress` (ambos jobs de `deploy.yml`).
- `stage9-complete`: los cuatro anteriores.

### D2b. Ownership de la copia duradera (Compliance evidence archive)

Owner único: `stage9-governance`. `stage9-testing` solo consume el record. Sin duplicación.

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

`stage9-complete` se añade al agregador raíz del deploy (`deploy-production.needs`, ver m1) junto a los agregadores
de Stage 8, de forma que el deploy a producción no proceda si algún gate de Stage 9 falla. Ciclo a verificar:
gate jobs → stage9-complete → raíz no debe retroalimentar a los gate jobs.

## Review findings (2026-12-17, @reviewer, design/arch)

Veredicto inicial: NEEDS CHANGES. Los items requeridos (C1, M1, M2, m3, m5, m7) fueron aplicados en este mismo
archivo y en spec.md/tasks.md. Items pendientes (suggestions, no bloqueantes):

- m1 (MINOR): nombrar explícitamente el agregador raíz (`deploy-production`) y añadir task de verificación de ciclo.
- m2 (MINOR): clarificar task 1.5 (no existe set "raíz" en el script) — duplicado de 3.2 o eliminar.
- m5 (MINOR): D1 cita "5 sub-cajas verificadas (§71)" pero §71 solo documenta TESTING; las 4 sub-cajas vienen de §23.3.
- m6 (MINOR): **aplicado** — §23.3 "Sequential" → "Cadena lógica (agregadores en paralelo; raíz exige todos)"; PERFORMANCE box marcado transitorio.
- m8 (MINOR): documentar el corte de convención `ci-stage8-*` → `cd-stage9-*` (stages CD 6-11).
- m9 (MINOR): commit hygiene — el trabajo de docs Stage 9 aterrizó dentro de `f9fc6c22` (scope incorrecto).
- nits: triplicación de literales de modo; `stage9-performance` vacuo transitorio; cross-ref a security-gate/policy-waf.

## Archivos afectados

- `scripts/ci/stage-aggregator-verdict.mjs` (modos + help text + JSDoc).
- `scripts/ci/stage-aggregator-verdict.test.mjs` (casos para los 5 modos).
- `.github/workflows/deploy.yml` (5 jobs nuevos en región STAGE 9 AGGREGATORS + enganche al raíz).
- `docs/CONTEXT-CICD.md`, `docs/ci-cd/ci-cd-pipeline-empresarial.md`.
