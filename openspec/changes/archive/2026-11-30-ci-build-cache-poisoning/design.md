# Design

## Context

El job `image` de `.github/workflows/build.yml` publica la imagen del server a GHCR. El step `Build and push` usa `docker/build-push-action` con `cache-from` y `cache-to` de tipo `gha` con scope `server-image`. El cache npm ya se desactiva en este workflow (anti cache-poisoning), pero las capas Docker se escriben en todos los eventos.

## Goals / Non-Goals

**Goals:**

- Restringir la escritura de caché Docker a eventos que no sean PRs (push a main, tags, merge queue).
- Mantener la lectura de caché incondicional para que los PRs sigan siendo rápidos.

**Non-Goals:**

- No cambiar la estrategia de caché (BuildKit/gha).
- No añadir Turborepo/Nx.
- No tocar el cache npm.

## Decisions

**D1: Condicionar solo `cache-to`, no `cache-from`**

- Alternativa considerada: desactivar ambos en PRs. Rechazada porque los PRs seguirían beneficiándose de la caché escrita por `main` (lectura segura, no envenenable).
- Rationale: la escritura es el vector de envenenamiento; la lectura no introduce código nuevo en la caché.

**D2: Usar `github.event_name != 'pull_request'` como condición**

- Consistente con el patrón ya usado en el mismo workflow para `push:` y `login to GHCR`.
- Alternativa considerada: `github.event_name == 'push'`. Rechazada porque excluiría `merge_group`, que también debe escribir caché (el merge queue publica la imagen).

## Risks / Trade-offs

- [Riesgo] PRs en forks tendrán builds más lentos (no escriben caché). → Mitigación: `cache-from` sigue activo, así que se benefician de la caché de `main`.
- [Trade-off] Ligeramente más complejidad en el YAML (un `if` adicional). Aceptable.

## Migration Plan

1. Editar `.github/workflows/build.yml`, step `Build and push`, añadir `cache-to: ${{ github.event_name != 'pull_request' && 'type=gha,mode=max,scope=server-image' || '' }}`.
2. Verificar que el YAML sigue siendo válido (actionlint).
3. Ejecutar un PR de prueba para confirmar que no se escribe caché (logs de build-push-action).

## Rollback

Revertir el commit que introdujo el cambio. Sin efectos secundarios persistentes (la caché es efímera por TTL).
