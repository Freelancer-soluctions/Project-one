# Tasks: ci-ruleset-config-drift-guard

## 1. Crear verifier script

- [ ] 1.1 Crear `scripts/ci/tag-ruleset-verify.mjs` que aserte live ruleset ≡ `buildTagRuleset()` output
- [ ] 1.2 Manejar caso `bypass_actors` no disponible (token no admin) → tratar como "unknown", emitir warning
- [ ] 1.3 Tests: ruleset correcto → pass; ruleset modificado → fail; ruleset ausente → fail

## 2. Extender workflow de drift

- [ ] 2.1 Añadir job `ruleset-config-drift` a `tag-immutability-drift.yml` (cron existente)
- [ ] 2.2 Ejecutar `tag-ruleset-verify.mjs` en el job
- [ ] 2.3 Si falla, emitir `::warning::` + crear issue via `gh issue create`
- [ ] 2.4 Test: ruleset deshabilitado → warning emitido + issue creado

## 3. Documentación

- [ ] 3.1 Documentar en `docs/CONTEXT-CICD.md` §29 que el guard compensa la ausencia de audit log en Free
- [ ] 3.2 Actualizar `docs/ci-cd/ci-cd-pipeline-empresarial.md` Stage 5 GOVERNANCE con referencia al guard
