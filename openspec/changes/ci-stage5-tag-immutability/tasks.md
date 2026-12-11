# Tasks: ci-stage5-tag-immutability

## 1. Ruleset de tags

- [ ] 1.1 Crear ruleset `target: tag` con patrón `v*.*.*` (restrict creations, updates, deletions)
- [ ] 1.2 Configurar bypass = solo el release actor (GitHub App bot)
- [ ] 1.3 Verificar que el ruleset se aplica (API check, test con push no autorizado)

## 2. Verificación post-push

- [ ] 2.1 Añadir step en job `publish`: `crane digest` del tag vs `indexDigest` esperado
- [ ] 2.2 Fail-closed: si difiere → `exit 1`
- [ ] 2.3 Test: push con digest diferente → job falla

## 3. Drift detection

- [ ] 3.1 Crear `scripts/ci/drift-detection.mjs` que itera tags `v*.*.*` y compara digests
- [ ] 3.2 Añadir workflow programado (cron diario) que ejecuta el script
- [ ] 3.3 Emitir `::warning::` si hay drift
- [ ] 3.4 Test: tag con digest diferente → warning emitido

## 4. Documentación

- [ ] 4.1 Documentar known-limitation en `docs/CONTEXT-CICD.md` §29
- [ ] 4.2 Actualizar `docs/ci-cd/ci-cd-pipeline-empresarial.md` Stage 5 con inmutabilidad
