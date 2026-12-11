# Tasks: ci-stage5-versioning

## 1. Decisión y preparación

- [ ] 1.1 Decidir changesets vs semantic-release → semantic-release ^25 (recomendación)
- [ ] 1.2 Verificar que `BOT_APP_PRIVATE_KEY` existe en secrets
- [ ] 1.3 Verificar que `crane` está disponible en el runner (instalar vía mise si no)

## 2. Migración a semantic-release

- [ ] 2.1 Reemplazar `@changesets/cli` por `semantic-release` + plugins en `package.json`
- [ ] 2.2 Crear `.releaserc` o `release.config.js` con la configuración (branches, tagFormat, plugins)
- [ ] 2.3 Configurar `@semantic-release/exec` con `successCmd` para alias in-workflow (`crane tag`)
- [ ] 2.4 Eliminar configuración de changesets (`.changeset/` directory, `changeset` scripts)

## 3. Workflow

- [ ] 3.1 Reescribir `release.yml`: job `version` con `needs: [stage5-security-complete]`, `if: success()`
- [ ] 3.2 Añadir `actions/create-github-app-token@v2` con `BOT_APP_PRIVATE_KEY`
- [ ] 3.3 Añadir step `npx semantic-release --dry-run` (fail-fast)
- [ ] 3.4 Añadir step `npx semantic-release` (release real)
- [ ] 3.5 Añadir `version` al agregador `stage5-packaging-complete` (needs: `publish`, `version`)

## 4. Tests

- [ ] 4.1 Dry-run: verificar que semantic-release detecta commits convencionales y calcula versión
- [ ] 4.2 Negative: gate falla → `version` no corre → no hay tag ni alias
- [ ] 4.3 Positive: gate pasa → version → tag de git + alias en registry

## 5. Documentación

- [ ] 5.1 Actualizar `docs/CONTEXT-CICD.md` §29 con la migración a semantic-release
- [ ] 5.2 Actualizar `docs/ci-cd/ci-cd-pipeline-empresarial.md` Stage 5 con job `version`
