# Tasks

## 1. Implementación

- [x] 1.1 Añadir en `docs/CONTEXT-CICD.md` una sección "SLSA target: L2 (push a main)" con criterio de aceptación, alcance (artefactos publicados en `push` a `main`) y justificación
- [x] 1.2 Documentar en la misma sección la excepción de `merge_group` (sin attestation, con motivo `build.yml:330-331`) y la de PR (sin publicación)
- [x] 1.3 Documentar en la misma sección por qué L3 queda fuera, con el mecanismo real: `id-token: write` y `attestations: write` a nivel de job en `image` (`build.yml:244-245`), y que no hay secreto de firma (firma keyless)
- [x] 1.4 Documentar el entorno de build: GitHub-hosted efímero (`runs-on: ubuntu-latest`), `permissions: {}` global (`build.yml:40`, `ci.yml:3`), y que no se introducirán self-hosted runners sin hardening (OIDC, aislamiento, efímeros)
- [x] 1.5 Documentar las condiciones para reconsiderar L3: distribución externa, o mover la attestation a un job o reusable workflow separado (G5, `docs/learning/build-gap-analysis.md:88-96`)
- [x] 1.6 Añadir en `docs/ci-cd/ci-cd-pipeline-empresarial.md` un puntero a la sección de `CONTEXT-CICD.md`, junto a la caja SUPPLY CHAIN / GOVERNANCE (~línea 2916), sin editar el diagrama

## 2. Verificación

- [ ] 2.1 Ejecutar `gh attestation verify` sobre el digest de una imagen publicada en `push` a `main`, confirmando que la attestation corresponde al repositorio y al workflow `build.yml`, y registrar el resultado
- [x] 2.2 Ejecutar `openspec validate ci-build-slsa-declaration` y confirmar que pasa
