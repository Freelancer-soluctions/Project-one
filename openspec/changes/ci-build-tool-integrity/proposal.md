# Proposal

## Why

La integridad de las herramientas del build (PW.6.1) ya está cubierta en buena parte por changes archivados: `permissions: {}` global, `MISE_LOCKED=1` con `install_args: --locked` en todos los usos de `jdx/mise-action`, el job `toolchain-verify` (`mise lock --check`, cableado a `prebuild-governance-complete`, change `ci-mise-toolchain-parity`), el pinning de acciones por SHA como gate bloqueante vía zizmor (`.github/zizmor.yml`) y `npm ci` con sha512 del lockfile.

El hueco real es doble: (a) la política (`mise install --locked` y `npm ci` obligatorios en CI) no está en `docs/CONTEXT-CICD.md`, y (b) ningún gate impide que alguien introduzca `npm install` o `mise install` sin `--locked` en un workflow. Hoy `toolchain-audit.mjs` solo vigila herramientas gestionadas por Mise invocadas fuera de Mise, no los comandos de instalación.

## What Changes

- Extender `scripts/ci/toolchain-audit.mjs` (ya ejecutado por `toolchain-verify`) con dos reglas: `npm-install` (`npm install`/`npm i` en posición de comando) y `mise-install-unlocked` (`mise install` sin `--locked`). Sin job nuevo: hereda el cableado existente a `prebuild-governance-complete`.
- Cubrir la extensión con tests en `scripts/ci/toolchain-audit.test.mjs` (incluido un falso positivo conocido: el mensaje de `echo` de `lockfile-audit`).
- Documentar en `docs/CONTEXT-CICD.md` la política de instalación en CI y el inventario de gates existentes de integridad (`toolchain-verify`, zizmor hash-pin, `permissions: {}`), con una fila en la tabla §3.3 para `toolchain-verify`.
- Añadir un puntero breve en `docs/ci-cd/ci-cd-pipeline-empresarial.md`.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

(none)

## Impact

- Affected code: `scripts/ci/toolchain-audit.mjs` y su test; `docs/CONTEXT-CICD.md`; `docs/ci-cd/ci-cd-pipeline-empresarial.md`.
- Sin cambios en `ci.yml` ni en `mise.toml`/`mise.lock`: el gate se activa por el step existente `node scripts/ci/toolchain-audit.mjs`.
- No API, schema, ni código de aplicación afectado.

## Non-goals

- No se introduce verificación de hash para cada binario individual (mise y npm ya cubren).
- No se duplica `mise lock --check` (ya en `toolchain-verify`).
- No se cambia el gestor de paquetes ni se añade un job nuevo.
- No se modifican permissions ni pinning: ya son gates vigentes; solo se documentan.

## Riesgos

- Bajo: la regla nueva puede dar falsos positivos en comandos de documentación dentro de `run:`. Mitigación: regla por posición de comando y test de regresión.
- Bajo: si un workflow necesita legítimamente `npm install`, el gate fallará; la excepción se documenta explícitamente, no se desactiva la regla.

## Dependencias

- Coordinación: `ci-build-config-drift` también modifica `ci.yml`. Este change no toca `ci.yml`, así que no hay conflicto de orden.
