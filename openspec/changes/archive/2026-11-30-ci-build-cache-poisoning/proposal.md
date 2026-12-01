# Proposal

## Why

El job `image` de `.github/workflows/build.yml` escribe caché de capas Docker (`cache-to: type=gha,mode=max,scope=server-image`) en **todos** los eventos, incluidos `pull_request` (forks incluidos). El cache npm ya se desactiva en este workflow para evitar cache-poisoning, pero las capas Docker siguen escribiéndose desde PRs. Un PR malicioso podría inyectar capas en la caché GHA que luego consume un run de `main`, comprometiendo el artifact publicado en GHCR. Es el único vector de envenenamiento de caché no mitigado del stage de build.

## What Changes

- Condicionar `cache-to` a `github.event_name != 'pull_request'` en el step `Build and push` del job `image` de `build.yml`, igual que ya se hace con `push:` y `login`.
- Mantener `cache-from: type=gha,scope=server-image` incondicional (lectura segura; solo la escritura se restringe).
- Documentar la decisión en el comentario existente del workflow (junto al bloque "Sin cache npm").

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

(none)

## Impact

- Affected code: `.github/workflows/build.yml` (job `image`, step `Build and push`).
- No API, schema, ni código de aplicación afectado. Cambio de CI/CD puramente.
- Comportamiento esperado: PRs siguen leyendo caché (builds rápidos) pero no la escriben; solo `push` a `main`/tags y merge queue escriben caché.

## Non-goals

- No cambia la estrategia de caché (BuildKit/gha se mantiene).
- No añade Turborepo/Nx (fuera de alcance de este change).
- No toca el cache npm (ya desactivado intencionalmente).

## Riesgos

- Bajo: el cambio reduce la frescura de la caché en PRs (más builds desde cero en forks), pero mantiene la seguridad.
- Mitigación: `cache-from` sigue activo, así que los PRs siguen beneficiándose de la caché escrita por `main`.

## Dependencias

- Ninguna. Change independiente.
