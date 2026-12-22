# Design - cd-stage10-production-smoke

## Decisiones

- D1: El smoke corre despues del 100% promovido y de la invalidacion de CDN (orden de DEPLOY); no durante el canary. Decision de diseño: el enrutado por header al canary solo esta documentado para Istio; no asumir soporte en ALB/NGINX/Gateway API.
- D2: Suite = subconjunto @smoke-prod de los journeys @smoke de Stage 7, restringido a lectura (guard estatico que falla el job si el spec contiene acciones de escritura: create/persist/charge/notify).
- D3: Identidad dedicada de smoke (cuenta/tenant propio, rol de solo lectura); nunca cuenta de cliente. Mitiga la ausencia de environments/secrets por environment en plan Free.
- D4: Trafico marcado con header/User-Agent propio para excluirlo de KPI de negocio y SLO (Stage 11).
- D5: Credenciales via secretos de repo (Free privado); mitigacion = rol de solo lectura.
- D6: Timeout total 2-5 min (valor a calibrar), fail-fast.
- D7: Reintentos 0 por defecto (Playwright no reintenta salvo config). Un test flaky se registra como ADVERTENCIA visible en el reporte; nunca se silencia. No se condicionan reintentos por mensaje de error (fragil).
- D8: Evidencia: JUnit + traces como artifact, referenciados por el Deployment event record (GOVERNANCE).
- D9: Fallo -> mismo camino que Auto-rollback [FF] de DEPLOY: blue-green scaleDownDelaySeconds > duracion smoke + invalidacion CDN (default 30s insuficiente); canary mecanismo de vuelta a revision anterior (probar en staging antes de prometer); si ya no es seguro revertir -> roll-forward [F1].
- D10: Un solo change (no split): todos los sub-gates son deterministicos; no hay baseline externo ni decision abierta que obligue a separar.
- D11: Enganche al root: el veredicto de testing-production-smoke llega a deploy-production.needs a traves del modo stage10-deploy-testing del agregador (dueño: cd-stage10-deploy-aggregator-topology), sin crear ciclo. El job corre con if: always() + precondicion explicita (100% promovido + CDN completado).

## ADR/RFC

- ADR: cd-stage10-production-smoke implementa el box TESTING Stage 10 (§14.10).

## Threat model

- Fail-closed: smoke falla -> rollback [FF] o roll-forward [F1]; nunca silenciar flaky.
- Identidad de solo lectura mitiga el riesgo de datos permanentes en produccion.

## Agregador

- Single job; se engancha a stage10-deploy-\* aggregator (dueño: cd-stage10-deploy-aggregator-topology). No requiere agregador propio.

## Archivos afectados

- .github/workflows/deploy.yml
- playwright config (retries:0, trace:retain-on-failure, reporter JUnit)
- scripts/ci/ (guard anti-escritura)
- docs/ci-cd/ci-cd-pipeline-empresarial.md
- docs/ci-cd/stage7-e2e-regression.md
- docs/traceability/cd-stage10-production-smoke.md

## Review findings

- Creado tras investigacion del box TESTING (Stage 10) por @researcher.

## Veredicto

- **Bloqueante (gate de release).**
