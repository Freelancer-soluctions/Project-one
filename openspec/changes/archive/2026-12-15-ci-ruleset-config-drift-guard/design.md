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
  1. **Step 1 (list):** GET `repos/{owner}/{repo}/rulesets?targets=tag` → busca ruleset con `name` matching el esperado. Si no existe → FAIL (absent).
  2. **Step 2 (by-id):** GET `repos/{owner}/{repo}/rulesets/{ruleset_id}` → obtiene `target`, `enforcement`, `conditions`, `rules`, `bypass_actors` (la LIST response omite estos campos).
  3. Verifica `target == "tag"`, `enforcement == "active"`
  4. Verifica `conditions.ref_name.include` contiene `refs/tags/v*.*.*`
  5. Verifica `rules` contiene `creation`, `update`, `deletion`
  6. Verifica `bypass_actors` contiene exactamente un `Integration` con `actor_id == APP_ID` y `bypass_mode == "always"`
  7. Verifica que NO hay `RepositoryRole` ni `OrganizationAdmin` en bypass
  8. Compara campos emitidos por `buildTagRuleset()` (name, target, enforcement, conditions.ref_name, rules, bypass_actors) contra la respuesta by-id, ignorando campos server-added (id, node_id, \_links, source, created_at, current_user_can_bypass)
- **NOTA:** `bypass_actors` solo se devuelve si el requester tiene write access al ruleset. Si el token no es admin-capable, `bypass_actors` se omite → tratar como "unknown" (no "empty") y emitir warning distinto.
- **Rationale:** El generador `tag-ruleset.mjs` ya produce el payload esperado. El verifier aserta que el live ≡ expected.
- **Caveat:** `bypass_actors` solo se devuelve con token admin. Si el token no es admin, el verifier debe tratar `bypass_actors` como "unknown" (no "empty") y emitir warning.

### D3: Alerting

- **Decisión:** `drift` emite `::warning::` + issue (dedup: buscar issue abierto con label `ruleset-drift` antes de crear; cerrar/comentar cuando el verifier pasa) y **no** falla (exit 0). `absent` y `unknown` (`--fail-on-absent --fail-on-unknown`) sí ponen el job en rojo además de abrir/comentar el issue. Los errores de infraestructura salen con `::error::` + `verdict=error` + issue. El issue se gestiona con `if: always()` para que corra aunque el verifier falle.
- **Rationale:** Este es un workflow programado (cron), no un required check — `exit 1` nunca bloquearía un PR, solo marcaría el run rojo. Un ruleset ausente o un token sin permiso es un guard roto, no un simple aviso de gobernanza: debe ser visible en el run y en el tracker. El drift de configuración sigue siendo warning + issue para evitar que un cambio intencional pinte el cron de rojo a diario.
- **Alternativa:** Fail-closed (`exit 1`). Viable si se quiere máxima seguridad, pero puede causar falsos positivos si el ruleset se modifica intencionalmente.

## Known limitations

- `bypass_actors` solo se devuelve a admins → el verifier necesita un token admin-capable
- En Free no hay audit log → el guard es la única defensa
- El guard detecta drift pero no lo previene (la prevención es el ruleset mismo)
- Si el ruleset se elimina completamente, el guard detecta la ausencia (fail)
- **Blind spot:** Un admin puede desactivar o eliminar el workflow `tag-immutability-drift.yml` vía Settings (no auditado en Free), dejando el guard silenciosamente apagado. Los cambios al archivo del workflow SÍ son auditables vía git/PR+DCO (firmados), pero las mutaciones de API no. Este guard compensa la brecha de audit log, no la elimina.
