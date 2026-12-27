# Proposal

## Why

Nuestro pipeline CI (`ci.yml`, ~5,900 líneas, 82 jobs) implementa correctamente el patrón estándar de DAG estático con condicionales en tiempo de ejecución (repo-discovery + 40+ jobs con `if:`, 10 aggregators con `always()`). Sin embargo, una investigación comparativa contra el state of the art (Buildkite, CircleCI, GitLab CI, Dagger, GHA 2026) identificó 4 gaps de alto valor que no hemos implementado:

1. **Cancel-semantics**: Los aggregators usan `always()` bare → en una cancelación manual, los gates siguen evaluando y pueden pasar en verde (falso positivo).
2. **Dynamic matrix fan-out**: Los test lanes son monolíticos (un job por workspace) → no hay paralelización por paquete/shard, el critical path es largo.
3. **DAG structural test**: No hay validación automatizada de invariantes del DAG (timeouts, needs↔if coherence, aggregator coverage, acyclicity).
4. **DAG observability**: No hay medición de critical path ni duration budget por tier → optimización a ciegas.

Estos gaps afectan correctness (1), performance (2), y mantenibilidad (3, 4) del pipeline. La implementación se documentó en `docs/ci-cd/pre-merge-gates-governance.md` §4.15.

## What Changes

- **Cancel-semantics audit**: Clasificar los 10 aggregators en "deben morir con el run" (`!cancelled() && always()`) vs "deben completarse" (`always()` bare). Auditar cada uno.
- **Dynamic matrix fan-out**: Crear job `test-discovery` que emite JSON de paquetes/shards afectados; reemplazar `test-unit-client` y `test-unit-server` por `strategy.matrix` con `fromJSON()`.
- **DAG structural test**: Crear `tests/ci/dag-structural.test.mjs` que parsea `ci.yml` y verifica invariantes (timeouts, needs↔if coherence, aggregator coverage, acyclicity, layer budget). Integrar en `npm run test:scripts`.
- **DAG observability**: Agregar step en `ci-complete` que consulta Actions API y genera reporte de critical path + duración por tier, con PR comment.

## Capabilities

### New Capabilities

- `ci-dag-cancel-semantics`: Clasificación y hardening de cancel-semantics en aggregators (P1)
- `ci-dag-matrix-fanout`: Dynamic matrix fan-out para test lanes monolíticos (P1)
- `ci-dag-structural-test`: Test automatizado de invariantes del DAG (P2)
- `ci-dag-observability`: Reporte de critical path + duration budget en ci-complete (P2)

### Modified Capabilities

(none — no existing spec requirements change)

## Impact

- **Affected files**: `.github/workflows/ci.yml` (aggregators, test lanes, ci-complete), `tests/ci/dag-structural.test.mjs` (nuevo), `package.json` (script test:scripts)
- **Dependencies**: `js-yaml` (para el structural test), `@actions/github` (para PR comment en observability)
- **Systems**: CI pipeline, ruleset 21227644 (no se modifica, solo se agregan jobs)
- **Risk**: Bajo para todos los items (no se cambian required checks ni ruleset)

## Non-goals

- No se migra a otra plataforma (Buildkite, Dagger, GitLab) — el patrón estático + matrix cubre nuestra escala
- No se descompone ci.yml en reusable workflows (riesgo de check-names)
- No se hace flattening de aggregator tiers (requiere coordinación con ruleset)
- No se implementa step-level parallel (GHA Jun 2026) — evaluar después

## Riesgos

- Matrix fan-out puede exceder el límite de 256 jobs/run si el monorepo crece mucho (mitigación: shard por paquete, no por archivo)
- El structural test puede tener falsos positivos si la estructura del YAML cambia (mitigación: mantener el test actualizado)
- La observabilidad depende de la Actions API (rate limits) — mitigación: cachear resultados

## Dependencias

- Research documentado en `docs/ci-cd/pre-merge-gates-governance.md` §4.15
- `docs/ci-cd/ci-cd-pipeline-empresarial.md` §23.3 (diagrama INFRAESTRUCTURA)
- Ruleset 21227644 (no se modifica, pero se verifica compatibilidad)
