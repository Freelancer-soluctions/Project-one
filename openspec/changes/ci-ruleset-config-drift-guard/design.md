# Design: ci-ruleset-config-drift-guard

## Context

El ruleset de tags es la única defensa contra mutación de tags en GHCR. En plan Free:

- No hay `enforcement: evaluate` (dry-run)
- No hay audit log streaming
- No hay Rule Insights
- `bypass_actors` solo se devuelve en GET a usuarios autorizados (admin)

Sin vigilancia, un admin podría:

- Desactivar `enforcement` (silenciosamente)
- Ampliar la lista de bypass (añadir roles/teams)
- Eliminar el ruleset completo

El guard de config-drift compensa la ausencia de audit log en Free.

## Decisions

### D1: Extender workflow existente vs crear nuevo

- **Decisión:** Extender `tag-immutability-drift.yml` (cron diario existente) con un job adicional `ruleset-config-drift`, en vez de crear un workflow separado.
- **Rationale:** Reutiliza la infraestructura de cron y alerting existente. Un solo workflow para ambos tipos de drift (digest + config).
- **Alternativa:** Workflow separado `ruleset-drift.yml`. Viable pero duplica infraestructura.

### D2: `tag-ruleset-verify.mjs` como aserción

- **Decisión:** Crear `scripts/ci/tag-ruleset-verify.mjs` que:
  1. GET `repos/{owner}/{repo}/rulesets?targets=tag`
  2. Busca ruleset con `name` matching el esperado
  3. Verifica `target == "tag"`, `enforcement == "active"`
  4. Verifica `conditions.ref_name.include` contiene `refs/tags/v*.*.*`
  5. Verifica `rules` contiene `creation`, `update`, `deletion`
  6. Verifica `bypass_actors` contiene exactamente un `Integration` con `actor_id == APP_ID`
  7. Verifica que NO hay `RepositoryRole` ni `OrganizationAdmin` en bypass
  8. Compara contra `buildTagRuleset()` output (fuente de verdad)
- **Rationale:** El generador `tag-ruleset.mjs` ya produce el payload esperado. El verifier aserta que el live ≡ expected.
- **Caveat:** `bypass_actors` solo se devuelve con token admin. Si el token no es admin, el verifier debe tratar `bypass_actors` como "unknown" (no "empty") y emitir warning.

### D3: Alerting

- **Decisión:** Emitir `::warning::` en el workflow + crear issue via `gh issue create` si hay drift. No fail-closed (para no bloquear PRs por un problema de gobernanza).
- **Rationale:** Config-drift es un problema de gobernanza, no de código. Un warning + issue es más apropiado que un fail que bloquea merges.
- **Alternativa:** Fail-closed (`exit 1`). Viable si se quiere máxima seguridad, pero puede causar falsos positivos si el ruleset se modifica intencionalmente.

## Known limitations

- `bypass_actors` solo se devuelve a admins → el verifier necesita un token admin-capable
- En Free no hay audit log → el guard es la única defensa
- El guard detecta drift pero no lo previene (la prevención es el ruleset mismo)
- Si el ruleset se elimina completamente, el guard detecta la ausencia (fail)
