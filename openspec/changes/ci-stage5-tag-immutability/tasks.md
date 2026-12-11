# Tasks: ci-stage5-tag-immutability

## 1. Ruleset de tags

- [ ] 1.1 Crear ruleset `target: tag` con patrón `v*.*.*` (restrict creations, updates, deletions)

  > **Pendiente de aplicar (mutación de gobernanza)**: el payload está implementado y testeado en
  > `scripts/ci/tag-ruleset.mjs` (`buildTagRuleset`, con tests), pero crearlo requiere el **integration id de la GitHub
  > App release**, que no vive en el repo. Aplicar:
  > `node scripts/ci/tag-ruleset.mjs --app-integration-id <ID> --out tag-ruleset.json` →
  > `gh api -X POST repos/<owner>/<repo>/rulesets --input tag-ruleset.json`.
  > No se aplicó a ciegas: un ruleset sin el bypass correcto haría fallar el `version` de Stage 5.

- [x] 1.2 Configurar bypass = solo el release actor (GitHub App bot)

  > Codificado en el payload: `bypass_actors: [{ actor_id, actor_type: 'Integration', bypass_mode: 'always' }]`.
  > El generador **se niega** a producir el payload sin `--app-integration-id` (evita un bypass vacío o abierto a
  > `RepositoryRole`).

- [ ] 1.3 Verificar que el ruleset se aplica (API check, test con push no autorizado)

  > No ejecutado: depende de 1.1 (ruleset real) y de credenciales. El runbook está en `docs/CONTEXT-CICD.md` §29.13.

## 2. Verificación post-push

- [x] 2.1 Añadir step en job `publish`: `crane digest` del tag vs `indexDigest` esperado

  > **Cubierto sin `crane`** (no está en `mise.toml`): `publish` inspecciona el tag recién publicado con
  > `docker buildx imagetools inspect` y `scripts/ci/published-digest-verify.mjs` exige `config.digest == tarConfigDigest`
  > del paquete. `digest-gate` repite la comprobación y además exige el mismo manifiesto que produjo `publish`.
  > No se compara contra `indexDigest`: el push es de una sola plataforma (no hay índice) y `image@digest` contra sí
  > mismo sería tautológico. Ver §29.11/§29.13.

- [x] 2.2 Fail-closed: si difiere → `exit 1`

  > `published-digest-verify.mjs` sale 1 ante mismatch, índice inesperado, config ausente o tag sobrescrito; el job falla
  > antes de atestar y de versionar.

- [x] 2.3 Test: push con digest diferente → job falla

  > `scripts/ci/published-digest-verify.test.mjs`: mismatch → exit 1; índice en el tag → exit 1; tag sobrescrito entre
  > jobs → exit 1.

## 3. Drift detection

- [x] 3.1 Crear `scripts/ci/drift-detection.mjs` que itera tags `v*.*.*` y compara digests

  > El "ledger" es el grafo de git: para cada `vX.Y.Z` se resuelve su commit, se deriva `sha-<short>` (mismo formato que
  > publica Stage 5) y se comparan los digests actuales del registry. También revisa los alias `X.Y` contra el último
  > patch estable. Funciones puras (`evaluateDrift`, `latestPatchPerMinor`) + CLI; soporta modo offline con
  > `--releases-json` / `--digests-json`.

- [x] 3.2 Añadir workflow programado (cron diario) que ejecuta el script

  > `.github/workflows/tag-immutability-drift.yml`: cron `0 4 * * *` + `workflow_dispatch`, `contents: read` /
  > `packages: read`, checkout `fetch-depth: 0` (necesita los tags), login GHCR y ejecución del script.

- [x] 3.3 Emitir `::warning::` si hay drift

  > Una anotación `::warning::[tag-immutability] ...` por hallazgo y exit 0 (solo detecta). `--fail-on-drift` lo
  > convierte en exit 1 para poder promoverlo a gate.

- [x] 3.4 Test: tag con digest diferente → warning emitido

  > `scripts/ci/drift-detection.test.mjs`: drift de versión, alias `X.Y` desactualizado, tags ausentes, pre-releases
  > excluidas del alias, y CLI con `::warning::` / exit 1 con `--fail-on-drift`.

## 4. Documentación

- [x] 4.1 Documentar known-limitation en `docs/CONTEXT-CICD.md` §29

  > Nueva subsección §29.13 (Fuentes pasa a §29.15, tras el candidate-registry), más filas de inventario en §3.4 para `stage5-packaging.yml` y
  > `tag-immutability-drift.yml`.

- [x] 4.2 Actualizar `docs/ci-cd/ci-cd-pipeline-empresarial.md` Stage 5 con inmutabilidad

## 5. Prerequisito: bypass de GitHub App en ruleset de rama

- [x] 5.1 Añadir el GitHub App (release actor) a la lista de bypass del ruleset de rama `main` (restrict creations/updates) para que semantic-release (Cambio 2) pueda pushear el commit de CHANGELOG a main protegida

  > **No aplica con la implementación del Cambio 2**: el `version` de Stage 5 NO crea commits en `main` (no hay
  > `@semantic-release/git` ni `@semantic-release/changelog`); el changelog va en las release notes de GitHub. El core de
  > semantic-release solo crea y pushea el tag `vX.Y.Z`, cubierto por el ruleset de tags (1.1). Si en el futuro se añade
  > el commit de CHANGELOG, este bypass vuelve a ser prerequisito (junto con firma SSH y signoff DCO).

- [x] 5.2 Verificar que el bypass funciona (test: push con App token → éxito; push sin bypass → bloqueado)

  > No aplica por el mismo motivo que 5.1. La verificación equivalente para el ruleset de tags está en 1.3.
