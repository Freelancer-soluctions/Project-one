# Tasks: ci-stage5-versioning

## 1. Decisión y preparación

- [x] 1.1 Decidir changesets vs semantic-release → semantic-release ^25 (recomendación)

  > Instalado `semantic-release@25.0.9` (devDependency, lockfile regenerado con `npm install --ignore-scripts`).
  > Compatible con Node 22.23.1 del `.nvmrc`; v26 exige Node ≥26.13.

- [x] 1.2 Verificar que `BOT_APP_PRIVATE_KEY` existe en secrets

  > El repo ya tiene `secrets.APP_ID` + `secrets.APP_PRIVATE_KEY` (los usa el `release.yml` de changesets); se reutilizan
  > sin crear un secreto nuevo. La existencia real en GitHub no se puede verificar desde el código: el job falla cerrado
  > en `Create GitHub App token` si falta.

- [x] 1.3 Verificar que `crane` está disponible en el runner (instalar vía mise si no)

  > **No aplica**: `crane` no está en `mise.toml` y no se instala. El alias se crea con
  > `docker buildx imagetools create -t <image>:<tag> <image>@<digest>` (registry-side, preserva el digest; buildx ya
  > está en los runners y ya lo usan otros jobs). Añadir `crane` obligaría a regenerar `mise.lock`.

## 2. Migración a semantic-release

- [ ] 2.1 Reemplazar `@changesets/cli` por `semantic-release` + plugins en `package.json`

  > **Parcial a propósito**: `semantic-release` se AÑADIÓ como devDependency, pero `@changesets/cli` /
  > `@changesets/changelog-github` NO se retiran. `release.yml` (changesets) está gobernado por las specs
  > `release-workflow` y `commit-signing-release-migration` y sigue `disabled_manually`; quitarlo exige un change de
  > limpieza propio (ver 2.4). El versionado activo es el de Stage 5.

- [x] 2.2 Crear `.releaserc` o `release.config.js` con la configuración (branches, tagFormat, plugins)

  > `release.config.mjs` (ESM, como el resto de `scripts/`): `branches: ['main']`, `tagFormat: 'v${version}'`,
  > plugins `commit-analyzer`, `release-notes-generator` y `github`. Sin `@semantic-release/npm` (paquete privado).

- [x] 2.3 Configurar `@semantic-release/exec` con `successCmd` para alias in-workflow (`crane tag`)

  > **Implementado sin `@semantic-release/exec`**: el alias lo crea un step del propio job
  > (`scripts/ci/release-version-alias.mjs`) después de `npx semantic-release`, leyendo el tag creado con
  > `git tag --points-at HEAD`. Mismo objetivo, sin plantillas frágiles de `successCmd` y con verificación de digest
  > testeable. Menos dependencias instaladas.

- [ ] 2.4 Eliminar configuración de changesets (`.changeset/` directory, `changeset` scripts)

  > **No hecho a propósito**: borrar `.changeset/`, los scripts `changeset`/`version:packages`/`release` y
  > `release.yml` contradice las specs vigentes `release-workflow` / `commit-signing-release-migration` y elimina el
  > único escaneo de secretos full-history PRE-release (el semanal vive en `scheduled-security.yml`). Se deja anotado
  > como follow-up de limpieza.

## 3. Workflow

- [x] 3.1 Reescribir `release.yml`: job `version` con `needs: [stage5-security-complete]`, `if: success()`

  > **Corregido en la implementación**: un `needs` NO puede apuntar a un job de OTRO workflow, así que `version` vive
  > en `.github/workflows/stage5-packaging.yml` (mismo workflow que `stage5-security-complete`), con
  > `needs: [transfer-gate, publish, stage5-security-complete]` e `if: ${{ success() }}`. `release.yml` no se reescribe
  > (ver 2.4).

- [x] 3.2 Añadir `actions/create-github-app-token@v2` con `BOT_APP_PRIVATE_KEY`

  > Con `secrets.APP_ID` + `secrets.APP_PRIVATE_KEY` (existentes) y `permission-contents: write` únicamente
  > (least privilege; el token no hereda todos los permisos de la App).

- [x] 3.3 Añadir step `npx semantic-release --dry-run` (fail-fast)
- [x] 3.4 Añadir step `npx semantic-release` (release real)
- [x] 3.5 Añadir `version` al agregador `stage5-packaging-complete` (needs: `publish`, `version`)

## 4. Tests

- [ ] 4.1 Dry-run: verificar que semantic-release detecta commits convencionales y calcula versión

  > Verificado parcialmente en local: `npx semantic-release --dry-run` carga los 3 plugins desde `node_modules` y
  > arranca, pero requiere un token real de la App y red para completar el análisis (se cortó por timeout). No se puede
  > validar el cálculo de versión sin credenciales.

- [x] 4.2 Negative: gate falla → `version` no corre → no hay tag ni alias

  > Por construcción: `version` declara `needs: [.., stage5-security-complete]` e `if: success()`, así que un fallo del
  > SECURITY de Stage 5 lo deja skipped. El agregador `stage5-packaging-complete` (test en
  > `stage-aggregator-verdict.test.mjs`) trata ese skip como rojo, así que `artifact-complete` también falla.

- [ ] 4.3 Positive: gate pasa → version → tag de git + alias en registry

  > No ejecutado: requiere push real a `main`, App token y GHCR. Los alias sí están cubiertos a nivel unitario
  > (`scripts/ci/release-version-alias.test.mjs`: tags estable/pre-release, dry-run, mismatch de digest, errores de
  > argumentos).

## 5. Documentación

- [x] 5.1 Actualizar `docs/CONTEXT-CICD.md` §29 con la migración a semantic-release

  > Nueva subsección §29.12 (Fuentes pasa a §29.13) + fila `version` en la tabla de jobs de §29.11.

- [x] 5.2 Actualizar `docs/ci-cd/ci-cd-pipeline-empresarial.md` Stage 5 con job `version`
