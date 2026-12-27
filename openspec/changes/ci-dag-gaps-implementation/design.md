# Design

## Context

El pipeline CI (`ci.yml`, ~5,900 líneas, 82 jobs) implementa un DAG estático con condicionales en tiempo de ejecución.
El research comparativo (Buildkite, CircleCI, GitLab CI, Dagger, GHA 2026) identificó 4 gaps de alto valor.
Ver `docs/ci-cd/pre-merge-gates-governance.md` §4.15 para el análisis completo.

## Goals / Non-Goals

**Goals:**

- Hardening de cancel-semantics en los 10 aggregators (correctness)
- Dynamic matrix fan-out para test lanes monolíticos (performance)
- Test automatizado de invariantes del DAG (mantenibilidad)
- Reporte de critical path + duration budget en ci-complete (observabilidad)

**Non-Goals:**

- No se migra a otra plataforma (Buildkite, Dagger, GitLab)
- No se descompone ci.yml en reusable workflows (riesgo de check-names)
- No se hace flattening de aggregator tiers (requiere coordinación con ruleset)
- No se implementa step-level parallel (GHA Jun 2026) — evaluar después

## Decisions

### D1: Cancel-semantics — clasificación de aggregators

**Decisión:** Clasificar cada aggregator como "gate" o "evidence" y ajustar la condición `if:`.

| Aggregator                     | Clasificación | Condición                                               | Razón                                                                     |
| ------------------------------ | ------------- | ------------------------------------------------------- | ------------------------------------------------------------------------- |
| `prebuild-governance-complete` | Gate          | `!cancelled() && always()`                              | Gate de calidad — debe morir con el run                                   |
| `prebuild-quality-complete`    | Gate          | `vars.CI_MINIMAL != 'true' && !cancelled() && always()` | Gate de calidad — debe morir con el run (preserva CI_MINIMAL fast-path)   |
| `prebuild-security-complete`   | Gate          | `vars.CI_MINIMAL != 'true' && !cancelled() && always()` | Gate de seguridad — debe morir con el run (preserva CI_MINIMAL fast-path) |
| `prebuild-tests-complete`      | Gate          | `vars.CI_MINIMAL != 'true' && !cancelled() && always()` | Gate de tests — debe morir con el run (preserva CI_MINIMAL fast-path)     |
| `build-complete`               | Gate          | `!cancelled() && always()`                              | Gate de build — debe morir con el run                                     |
| `postbuild-tests-complete`     | Gate          | `!cancelled() && always()`                              | Gate de tests post-build — debe morir con el run                          |
| `postbuild-security-complete`  | Gate          | `!cancelled() && always()`                              | Gate de seguridad post-build — debe morir con el run                      |
| `postbuild-analysis-complete`  | Gate          | `!cancelled() && always()`                              | Gate de análisis — debe morir con el run                                  |
| `zombie-workflow-guard`        | Evidence      | `always()`                                              | Debe completarse para dejar rastro                                        |
| `ci-complete`                  | Gate          | `vars.CI_MINIMAL != 'true' && !cancelled() && always()` | Gate final — debe morir con el run (preserva CI_MINIMAL fast-path)        |

**Alternativa considerada:** Usar `!cancelled()` sin `always()` para gates. Rechazada porque `!cancelled()` solo (status-check function) no fuerza evaluación cuando un dependency falla; se necesita `always()` para que el aggregator evalúe el veredicto independientemente del resultado de dependencias.

### D2: Dynamic matrix fan-out — discovery job

**Decisión:** Crear un job `test-discovery` que analiza el diff y emite JSON de paquetes/shards afectados. Usar `strategy.matrix` con `fromJSON()` en los test lanes.

**Implementación:**

```yaml
test-discovery:
  outputs:
    matrix: ${{ steps.discover.outputs.matrix }}
  steps:
    - name: Discover affected packages
      id: discover
      run: |
        # Analizar diff y generar JSON de paquetes
        # Para PR: solo paquetes afectados
        # Para merge_group/workflow_dispatch: todos los paquetes
        echo "matrix={\"include\":[...]}" >> $GITHUB_OUTPUT

test-unit-client:
  needs: test-discovery
  strategy:
    matrix: ${{ fromJSON(needs.test-discovery.outputs.matrix) }}
  # ... run tests for matrix.package
```

**Alternativa considerada:** Usar `dorny/paths-filter` `changes` output directamente como matrix. Rechazada porque el formato de output no es compatible con `fromJSON()` sin transformación.

### D3: DAG structural test — js-yaml + vitest

**Decisión:** Usar `js-yaml` para parsear `ci.yml` y vitest para las aserciones. Integrar en `npm run test:scripts`.

**Implementación:**

- Archivo: `tests/ci/dag-structural.test.mjs`
- Editar `config/vitest/vitest.scripts.config.js` para incluir `tests/ci/**/*.test.mjs` en el include (actualmente solo `scripts/ci/*.test.mjs` y `scripts/*.test.mjs`)
- Parsear YAML con `js-yaml`
- Verificar invariantes: timeouts, needs↔if coherence, aggregator coverage, acyclicity, layer budget
- Configurable: layer budget como constante en el test

**Alternativa considerada:** Usar `actionlint` para validación estructural. Rechazada porque actionlint no verifica invariantes de negocio (aggregator coverage, layer budget).

### D4: DAG observability — Actions API en ci-complete

**Decisión:** Agregar un step en `ci-complete` que consulta la Actions API para obtener duraciones de jobs y genera un reporte de critical path + duration budget.

**Implementación:**

- Agregar `pull-requests: write` a los permisos de ci-complete (actualmente solo `contents: read`) para publicar PR comments
- Usar `actions/github-script` para consultar `GET /repos/{owner}/{repo}/actions/runs/{run_id}/jobs`
- Calcular critical path (aproximación: suma de la duración máxima por tier secuencial:
  prebuild + build + postbuild + other), ya que la Actions API no expone el grafo `needs`.
  El grafo se podría derivar parseando ci.yml (futuro), pero el reporte es advisory.
- Comparar contra budget (global de 600s en esta iteración; por-tier en iteración futura)
- Publicar como PR comment (actualizar existente si ya hay uno)

**Alternativa considerada:** Usar una action de terceros (OpsGraph). Rechazada porque depende de un servicio externo y no es reproducible localmente.

## Risks / Trade-offs

- [Matrix fan-out puede exceder 256 jobs/run si el monorepo crece mucho] → Mitigación: shard por paquete, no por archivo individual
- [Structural test puede tener falsos positivos si la estructura del YAML cambia] → Mitigación: mantener el test actualizado, documentar invariantes
- [Observability depende de la Actions API (rate limits)] → Mitigación: cachear resultados, usar `GITHUB_TOKEN` con permisos mínimos
- [Cancel-semantics audit puede revelar aggregators mal clasificados] → Mitigación: revisar cada uno individualmente

## Migration Plan

1. **Fase 1 (Cancel-semantics):** Auditar y modificar los 10 aggregators en ci.yml. Sin cambios en ruleset.
2. **Fase 2 (Matrix fan-out):** Crear test-discovery + modificar test lanes. Requiere reorganización de tests por paquete.
3. **Fase 3 (Structural test):** Crear test + integrar en test:scripts. Sin cambios en ci.yml.
4. **Fase 4 (Observability):** Agregar step en ci-complete. Sin cambios en ruleset.

Cada fase es independiente y puede desplegarse por separado.

## Open Questions

(none — all decisions resolved)
