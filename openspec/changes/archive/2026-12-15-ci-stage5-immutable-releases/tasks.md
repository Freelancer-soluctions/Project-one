# Tasks: ci-stage5-immutable-releases

## 1. Habilitar Immutable Releases

- [x] 1.1 Habilitar via REST API: `PUT /repos/{owner}/{repo}/immutable-releases` (o toggle en Settings) — hecho 2026-12-11
- [x] 1.2 Verificar con `GET /repos/{owner}/{repo}/immutable-releases` (200 = habilitado, 404 = deshabilitado) — `{"enabled":true,"enforced_by_owner":false}`
- [ ] 1.3 Publicar una release de prueba y verificar que el tag se bloquea (no se puede mover ni borrar)

## 2. Assertion en CI/governance

- [x] 2.1 Añadir step en workflow existente (ej: `tag-immutability-drift.yml`) que verifique `GET /repos/{owner}/{repo}/immutable-releases` devuelve 200. Distinguir 401/403 (falta de permisos → "unknown", warning) de 404 (deshabilitado → fail o warn).
  - Desviación: `administration: read` NO es un scope válido de `permissions:` en GitHub Actions (actionlint lo rechaza). El GET usa el secret `IMMUTABLE_RELEASES_TOKEN` (PAT/App con Administration: read); sin él, `GITHUB_TOKEN` da 403 → unknown warning.
- [x] 2.2 Si devuelve 404, fallar (fail-closed) en el check programado (cron). En PR-blocking checks, emitir `::warning::` (no bloquear PRs por gobernanza). Implementado con `--fail-on-disabled` (cron) y modo warning por defecto (PR).
- [x] 2.3 Test: Immutable Releases deshabilitado → fail emitido (ejecutar en repo de prueba, NO en produccion; o extraer la logica a funcion pura con unit test) — `scripts/ci/immutable-releases.test.mjs` (funciones puras + request + CLI).

## 3. Corregir documentación

- [x] 3.1 Verificar que `ci-stage5-tag-immutability/design.md` linea 5 ya fue corregida (feature separada con su propia REST API). La correccion se aplico en la sesion anterior. Confirmar que el texto es preciso.
- [x] 3.2 Corregir `ci-cd-pipeline-empresarial.md` §Immutable Releases: "no se puede modificar el artifact" → "tag lock + attestation Sigstore + resurrection-attack protection"
- [x] 3.3 Documentar en `docs/CONTEXT-CICD.md` §29.13 que Immutable Releases es una capa adicional

## 4. Verificación

- [ ] 4.1 Publicar release de prueba (tag v0.0.0-immutable-test) → verificar tag bloqueado (git push --force falla). El nombre del tag quedara reservado permanentemente.
- [ ] 4.2 Verificar que la attestation Sigstore se auto-genera (comando: `gh attestation verify <tag> --owner <ORG> --predicate-type <type>` o GET /repos/{owner}/{repo}/attestations)
- [ ] 4.3 Verificar que el tag no se puede reutilizar tras borrar la release (resurrection protection). Usar tag de prueba (ej: v0.0.0-immutable-test) — el nombre quedara reservado permanentemente.
