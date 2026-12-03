# Design

## Context

Para los artefactos publicados en `push` a `main`, el pipeline cumple los requisitos de SLSA L2:

- Build en plataforma alojada: los jobs de `build.yml` usan `runs-on: ubuntu-latest` (lo verificado: 6 jobs, ninguno self-hosted).
- Provenance generada y firmada por la plataforma: `actions/attest-build-provenance` (SHA-pineado, `build.yml:334`) con `subject-digest` del push (`build.yml:337`), firma keyless vía OIDC. No hay secreto de firma.
- Permisos mínimos: `permissions: {}` global (`build.yml:40`, `ci.yml:3`); el job `image` concede `id-token: write` y `attestations: write` (`build.yml:244-245`).

Alcance real de la attestation: solo `if: github.event_name == 'push'` (`build.yml:332-333`). Las imágenes de `merge_group` se publican (`build.yml:316`, login en `build.yml:279` (job image) y `build.yml:471` (job trivy)) sin attestation SLSA; las de PR no se publican.

## Goals / Non-Goals

**Goals:**

- Declarar SLSA L2 con alcance explícito: artefactos publicados en `push` a `main`.
- Documentar la excepción de `merge_group` y el motivo.
- Documentar por qué L3 queda fuera y qué condiciones lo reabren.

**Non-Goals:**

- No implementar L3.
- No cambiar `build.yml`: ni el alcance de la attestation ni los permisos OIDC.

## Decisions

**D1: Declarar L2 con alcance `push` a `main`, no L3**

- Alternativa A: declarar L2 para todas las imágenes publicadas, incluida `merge_group`. Rechazada: sería falso, la attestation no existe en ese evento.
- Alternativa B: declarar L3. Rechazada: L3 exige aislar la generación de provenance de los pasos de build; hoy `id-token: write` está a nivel de job (`build.yml:244-245`), así que cualquier step del job puede solicitar tokens OIDC. No hay secreto de firma que aislar.
- Elegida: L2 para `push` a `main`, con la excepción de `merge_group` escrita explícitamente.

**D2: Mecanismo real de la brecha L3**

- La brecha es la identidad OIDC compartida con los steps de build dentro del mismo job, no la ausencia de un secreto. La corrección es mover la attestation a un job o reusable workflow separado (G5, `docs/learning/build-gap-analysis.md:88-96`).

**D3: Verificación real, no solo validación del change**

- La tarea de verificación ejecuta `gh attestation verify` sobre el digest de una imagen publicada en `push` a `main`, y comprueba que la attestation corresponde al repo y al workflow `build.yml`. `openspec validate` no verifica el contenido de la declaración.

**D4: Documentos destino**

- Fuente de la declaración: `docs/CONTEXT-CICD.md` (nueva sección).
- Puntero: `docs/ci-cd/ci-cd-pipeline-empresarial.md`, referenciando la caja SUPPLY CHAIN / GOVERNANCE (~línea 2916). No existe README del pipeline ni archivo PRD con ese nombre.

## Risks / Trade-offs

- [Riesgo bajo] Falsa garantía si la declaración se lee sin alcance. → El alcance va junto al nivel declarado.
- [Riesgo bajo] La declaración queda desactualizada si cambia el modelo de distribución. → Revisarla al añadir distribución externa o al mover la attestation.

## Migration Plan

1. Añadir la sección "SLSA target: L2 (push a main)" en `docs/CONTEXT-CICD.md`, con alcance, excepciones y justificación de L3.
2. Añadir el puntero en `docs/ci-cd/ci-cd-pipeline-empresarial.md`.
3. Ejecutar la verificación `gh attestation verify` sobre una imagen publicada en `push` y registrar el resultado.

## Rollback

Revertir el commit. Sin efectos secundarios: solo documentación.
