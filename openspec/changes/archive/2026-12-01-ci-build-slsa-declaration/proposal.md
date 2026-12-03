# Proposal

## Why

El pipeline cumple los requisitos de SLSA L2 para los artefactos publicados en `push` a `main`: build en plataforma alojada (`runs-on: ubuntu-latest`), provenance firmada por la plataforma (`actions/attest-build-provenance` con identidad OIDC keyless, `build.yml:332-337`) y `permissions: {}` global (`build.yml:40`). El nivel objetivo no está declarado, y el alcance no está acotado: las imágenes de `merge_group` se publican en GHCR sin attestation (`build.yml:316` publica, `build.yml:332-333` attesta solo en `push`). Sin declaración con alcance explícito no hay criterio de aceptación medible ni queda claro por qué no se apunta a L3.

## What Changes

- Declarar SLSA L2 como objetivo aceptado para artefactos publicados en `push` a `main`, en `docs/CONTEXT-CICD.md` (nueva sección) y como puntero en `docs/ci-cd/ci-cd-pipeline-empresarial.md`.
- Declarar explícitamente que las imágenes de `merge_group` y las de PR no tienen attestation SLSA, con su motivo (`build.yml:330-331`: el commit de la merge queue es efímero).
- Documentar por qué L3 queda fuera de alcance con el mecanismo real: la identidad OIDC (`id-token: write`, `attestations: write`) está a nivel de job en `image` (`build.yml:244-245`), así que cualquier step del job puede solicitar tokens; L3 exige aislar la generación de provenance de los pasos de build. No hay secreto de firma: la firma es keyless.
- Documentar las condiciones para reconsiderar L3: distribución externa, o mover la attestation a un job o reusable workflow separado (G5, `docs/learning/build-gap-analysis.md:88-96`).
- Documentar que el entorno es GitHub-hosted efímero y que no se introducirán self-hosted runners sin hardening (OIDC, aislamiento, efímeros).

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

(none)

## Impact

- Affected docs: `docs/CONTEXT-CICD.md` (nueva sección), `docs/ci-cd/ci-cd-pipeline-empresarial.md` (puntero; la caja SUPPLY CHAIN / GOVERNANCE se referencia, no se edita).
- No cambia `build.yml` ni ningún otro workflow. No API, schema, ni código de aplicación.

## Non-goals

- No implementar SLSA L3.
- No cambiar el workflow de build (ni el alcance de la attestation ni los permisos de `id-token`).
- No modificar el PRD: no hay un archivo PRD independiente con ese nombre; la fuente normativa usada es `docs/learning/build-gap-analysis.md` (decisión D6).

## Riesgos

- Bajo: la declaración puede generar falsa garantía si se lee sin su alcance. Mitigación: el alcance (push a `main`) y las excepciones (`merge_group`, PR) están escritos junto al nivel declarado.
- Bajo: la declaración puede quedar desactualizada si cambia el modelo de distribución. Mitigación: revisarla cuando se añada distribución externa o se mueva la attestation.

## Dependencias

- Ninguna. Change independiente, puede ejecutarse en paralelo con los demás `ci-build-*`.
