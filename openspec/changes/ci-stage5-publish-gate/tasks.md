# Tasks: ci-stage5-publish-gate

## 1. Eliminar push de Stage 3

- [ ] 1.1 En `build.yml`, job `image`: quitar `packages: write` de permissions (o mantener solo para candidate tag `sha-<short>` si se implementa Cambio 4)
- [ ] 1.2 Verificar que el build sigue funcionando sin push (solo export de tar)
- [ ] 1.3 Actualizar comentarios en `build.yml` que referencian el push a GHCR

## 2. Habilitar workflow de Stage 5

- [ ] 2.1 Re-habilitar `deploy.yml` (quitar `disabled_manually`) o crear `stage5-packaging.yml` nuevo
- [ ] 2.2 Extraer `transfer-gate` a workflow activo si se crea workflow nuevo
- [ ] 2.3 Verificar que el gate corre en PRs a main

## 3. Añadir job `publish`

- [ ] 3.1 Crear job `publish` con `needs: [transfer-gate]` (o `stage5-security-complete`)
- [ ] 3.2 Usar `crane push dist/app-image.tar ghcr.io/${{ github.repository }}@<digest>` o `docker load` + push
- [ ] 3.3 Añadir verificación post-push: `crane digest` == `indexDigest` del transfer-package
- [ ] 3.4 Permissions: `packages: write`, `contents: read` (sin `id-token` en publish)

## 4. Añadir jobs SECURITY

- [ ] 4.1 Crear job `digest-gate` (ya existe como `transfer-gate`, renombrar o referenciar)
- [ ] 4.2 Crear job `attest` (reusable workflow, `id-token:write` + `attestations:write` + `artifact-metadata:write` + `packages:write`)
- [ ] 4.3 Crear job `self-check` (`gh attestation verify` con `--signer-workflow`, `--predicate-type`, `--deny-self-hosted-runners`)

## 5. Añadir agregadores

- [ ] 5.1 Crear `stage5-packaging-complete` (needs: `publish`, `version`) con `stage-aggregator-verdict.mjs stage5-packaging`
- [ ] 5.2 Crear `stage5-security-complete` (needs: `digest-gate`, `attest`, `self-check`) con `stage-aggregator-verdict.mjs stage5-security`
- [ ] 5.3 Crear `artifact-complete` (needs: `stage5-packaging-complete`, `stage5-security-complete`) con `stage-aggregator-verdict.mjs artifact`
- [ ] 5.4 Añadir modo `stage5-packaging`, `stage5-security`, `artifact` a `stage-aggregator-verdict.mjs`

## 6. Required check en ruleset

- [ ] 6.1 Añadir `Artifact Complete` como required check en ruleset de main (vía `scripts/ci/ruleset-add-check.mjs`)
- [ ] 6.2 Verificar que el check aparece en el ruleset (API check)

## 7. Tests

- [ ] 7.1 Negative case: gate falla → `publish` no corre → no hay push
- [ ] 7.2 Negative case: digest mismatch post-push → job falla
- [ ] 7.3 Positive case: gate pasa → publish → digest verificado → agregadores verdes
- [ ] 7.4 Verificar que `stage5-complete` falla si algún sub-agregador falla

## 8. Documentación

- [ ] 8.1 Actualizar `docs/CONTEXT-CICD.md` §29 con la nueva estructura de Stage 5
- [ ] 8.2 Actualizar `docs/ci-cd/ci-cd-pipeline-empresarial.md` Stage 5 con nombres de jobs y agregadores
