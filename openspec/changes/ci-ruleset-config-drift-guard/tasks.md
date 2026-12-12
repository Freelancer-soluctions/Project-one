# Tasks: ci-ruleset-config-drift-guard

## 1. Crear verifier script

- [x] 1.1 Crear `scripts/ci/tag-ruleset-verify.mjs` que aserte live ruleset ≡ `buildTagRuleset()` output (comparacion por subconjunto de campos: name, target, enforcement, conditions.ref_name, rules, bypass_actors; ignorar campos server-added: id, node_id, \_links, source, created_at, current_user_can_bypass). Usar dos pasos: (1) GET /rulesets?targets=tag para obtener id/ausencia, (2) GET /rulesets/{id} para obtener conditions/rules/bypass_actors.
- [x] 1.2 Manejar caso `bypass_actors` no disponible (token no admin) → tratar como "unknown", emitir warning
- [x] 1.3 Tests: ruleset correcto → pass; ruleset modificado → fail; ruleset ausente → fail

## 2. Extender workflow de drift

- [x] 2.1 Añadir job `ruleset-config-drift` a `tag-immutability-drift.yml` (cron existente)
- [x] 2.2 Ejecutar `tag-ruleset-verify.mjs` en el job
- [x] 2.3 Si falla, emitir `::warning::` + crear issue via `gh issue create`
- [x] 2.4 Test: ruleset deshabilitado → warning emitido + issue creado

## 3. Documentación

- [x] 3.1 Documentar en `docs/CONTEXT-CICD.md` §29 que el guard compensa la ausencia de audit log en Free
- [x] 3.2 Actualizar `docs/ci-cd/ci-cd-pipeline-empresarial.md` Stage 5 GOVERNANCE con referencia al guard

## 4. Prerequisitos y permisos

- [x] 4.1 Añadir job-level permissions al job `ruleset-config-drift`: `contents: read`, `administration: read` (o `write` si `read` no devuelve bypass_actors), `issues: write`
  - **Desviación:** `administration` NO es un scope válido de `permissions:` en Actions (`actionlint`: `unknown permission scope "administration"`). Igual que `ci-stage5-immutable-releases`, el job usa `contents: read` + `issues: write` y un token admin-capable por secret (`RULESET_ADMIN_TOKEN`, fallback `IMMUTABLE_RELEASES_TOKEN`).
- [x] 4.2 Documentar que `secrets.APP_ID` es la fuente del actor_id (ya existe en el repo, usado por release.yml, stage5-packaging.yml)
- [x] 4.3 Añadir prerequisito: NO habilitar el cron job hasta que `ci-stage5-tag-immutability` task 1.1 (aplicar ruleset) esté completado. Mientras el ruleset no exista, el guard reporta "absent" cada día.
  - **Implementación:** el job está gated por la variable `vars.RULESET_GUARD_ENABLED`; se activa con `gh variable set RULESET_GUARD_ENABLED --body true` cuando el ruleset exista.
- [x] 4.4 Definir transición: mientras el ruleset no exista, emitir warning una sola vez (no crear issue diario)
  - **Implementación:** el cron no corre hasta que se active `RULESET_GUARD_ENABLED`, así que no hay issue diario en la transición. Con el guard activado, `absent` es fallo (rojo + issue deduplicado); un `workflow_dispatch` manual antes de aplicar el ruleset reporta `absent` y el issue se cierra con el primer run verde.

## 5. Tests adicionales

- [x] 5.1 Test: bypass_actors ausente en respuesta (token no admin) → tratar como "unknown", emitir warning distinto, exit 0
- [x] 5.2 Test: issue dedup — si ya existe un issue abierto con label `ruleset-drift`, no crear otro
- [x] 5.3 Test: close-on-recovery — si el verifier pasa, cerrar/comentar el issue abierto

## 6. Coordinación con ci-stage5-immutable-releases

- [x] 6.1 Verificar que `ci-stage5-immutable-releases` (tasks.md 2.1) no duplica el job de permisos — ambos changes tocan `tag-immutability-drift.yml`
  - Verificado: ese change añade un step al job `drift` existente; este añade un job nuevo con sus propios `permissions:`.
- [x] 6.2 Documentar que este change asume que `ci-stage5-immutable-releases` añade `administration: read` primero
  - **Corregido:** ese change NO añade `administration: read` (scope inválido); usa el secret `IMMUTABLE_RELEASES_TOKEN`. Este change documenta el mismo patrón y reutiliza ese secret como fallback.

## 7. Verificación

- [x] 7.1 `npm run test:scripts` (32 tests nuevos en `tag-ruleset-verify.test.mjs`)
- [x] 7.2 `mise exec -- actionlint .github/workflows/tag-immutability-drift.yml`
- [x] 7.3 Cubrir `absent`/`unknown`/`error` en el alerting: issue para todo veredicto ≠ `ok`, rojo en `absent`/`unknown` vía flags, `verdict=error` en fallos de infraestructura, `bypass_mode` comparado.
- [ ] 7.4 Verificación runtime: aplicar el ruleset con el integration id real y activar `RULESET_GUARD_ENABLED` (requiere el secret admin y una corrida real; no ejecutado en local). Validar también que la API omite `bypass_actors` (no `[]`) sin token admin.
