# Tasks: ci-stage5-immutable-releases

## 1. Habilitar Immutable Releases

- [ ] 1.1 Habilitar via REST API: `PUT /repos/{owner}/{repo}/immutable-releases` (o toggle en Settings)
- [ ] 1.2 Verificar con `GET /repos/{owner}/{repo}/immutable-releases` (200 = habilitado, 404 = deshabilitado)
- [ ] 1.3 Publicar una release de prueba y verificar que el tag se bloquea (no se puede mover ni borrar)

## 2. Assertion en CI/governance

- [ ] 2.1 Añadir step en workflow existente (ej: `tag-immutability-drift.yml`) que verifique `GET /repos/{owner}/{repo}/immutable-releases` devuelve 200
- [ ] 2.2 Si devuelve 404, emitir `::warning::` o fallar (fail-closed recomendado)
- [ ] 2.3 Test: Immutable Releases deshabilitado → warning/fail emitido

## 3. Corregir documentación

- [ ] 3.1 Corregir `ci-stage5-tag-immutability/design.md` línea 5: "solo para git tags vía rulesets" → "feature separada con su propia REST API, complementaria al ruleset"
- [ ] 3.2 Corregir `ci-cd-pipeline-empresarial.md` §Immutable Releases: "no se puede modificar el artifact" → "tag lock + attestation Sigstore + resurrection-attack protection"
- [ ] 3.3 Documentar en `docs/CONTEXT-CICD.md` §29 que Immutable Releases es una capa adicional

## 4. Verificación

- [ ] 4.1 Publicar release de prueba → verificar tag bloqueado (git push --force falla)
- [ ] 4.2 Verificar que la attestation Sigstore se auto-genera
- [ ] 4.3 Verificar que el tag no se puede reutilizar tras borrar la release (resurrection protection)
