# Tasks

## 1. Implementación

- [x] 1.1 Añadir en `docs/CONTEXT-CICD.md` una sección "SLSA target: L2 (push a main)" con criterio de aceptación, alcance (artefactos publicados en `push` a `main`) y justificación
- [x] 1.2 Documentar en la misma sección la excepción de `merge_group` (sin attestation, con motivo `build.yml:330-331`) y la de PR (sin publicación)
- [x] 1.3 Documentar en la misma sección por qué L3 queda fuera, con el mecanismo real: `id-token: write` y `attestations: write` a nivel de job en `image` (`build.yml:244-245`), y que no hay secreto de firma (firma keyless)
- [x] 1.4 Documentar el entorno de build: GitHub-hosted efímero (`runs-on: ubuntu-latest`), `permissions: {}` global (`build.yml:40`, `ci.yml:3`), y que no se introducirán self-hosted runners sin hardening (OIDC, aislamiento, efímeros)
- [x] 1.5 Documentar las condiciones para reconsiderar L3: distribución externa, o mover la attestation a un job o reusable workflow separado (G5, `docs/learning/build-gap-analysis.md:88-96`)
- [x] 1.6 Añadir en `docs/ci-cd/ci-cd-pipeline-empresarial.md` un puntero a la sección de `CONTEXT-CICD.md` que referencia la caja SUPPLY CHAIN / GOVERNANCE (colocado al final del documento, patrón §18; el diagrama no se edita)

## 2. Verificación

- [x] 2.1 Ejecutar `gh attestation verify` sobre el digest de una imagen publicada en `push` a `main`, confirmando que la attestation corresponde al repositorio y al workflow `build.yml`, y registrar el resultado
  - Evidencia (2026-12-01, TBD: sin push directo a main): CI run 46743391639 (push a main, commit a2d934a6...) publicó imagen con attestation (step "Attest build provenance" = success, subject-digest sha256:f2ad4a4c9891c6124086cd8e551dcb8936f1ccf6087fe645242650a7dafd7bbb, attestation 74853404). Verificación vía API pública de attestations confirma subject=ghcr.io/freelancer-soluciones/project-one@sha256:f2ad..., workflow=.github/workflows/build.yml, event=push, runner=github-hosted, builder.id=.../build.yml@refs/heads/main. El comando `gh attestation verify` contra GHCR no se pudo ejecutar porque el manifest ya fue recolectado por GHCR (MANIFEST_UNKNOWN); para una verificación literal futura sobre una imagen vigente: `gh attestation verify oci://ghcr.io/freelancer-soluciones/project-one:<tag> --repo Freelancer-soluciones/Project-one`.
- [x] 2.2 Ejecutar `openspec validate ci-build-slsa-declaration` y confirmar que pasa
