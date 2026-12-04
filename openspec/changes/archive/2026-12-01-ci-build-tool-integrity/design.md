# Design

## Context

El repo usa Mise (`mise.toml`, `mise.lock`) y npm workspaces con `package-lock.json`. Ya existen gates de integridad de herramientas: `toolchain-verify` (`ci.yml:195`, `mise lock --check` y paridad de versiones, cableado a `prebuild-governance-complete.needs`), `MISE_LOCKED=1` y `install_args: --locked` en `jdx/mise-action`, `permissions: {}` global y pinning de acciones por SHA vía zizmor (`.github/zizmor.yml`). Este change no repite esos gates.

`toolchain-audit.mjs` se ejecuta dentro de `toolchain-verify` (`ci.yml:237`) y hoy solo detecta herramientas gestionadas por Mise invocadas fuera de Mise. No detecta comandos de instalación no bloqueados.

## Goals / Non-Goals

**Goals:**

- Impedir por gate que un workflow introduzca `npm install` o `mise install` sin `--locked`.
- Documentar la política de instalación en CI y el inventario de gates de integridad existentes.

**Non-Goals:**

- No verificar hash de cada binario individual.
- No duplicar `mise lock --check`.
- No cambiar el gestor de paquetes ni añadir job nuevo.

## Decisions

**D1: Extender `toolchain-audit.mjs` en vez de crear un job nuevo**

- Alternativa A: job `tool-integrity` nuevo. Rechazada: exige wiring nuevo al agregador y duplica el `mise install` que ya hace `toolchain-verify`.
- Alternativa B: step dentro de `toolchain-verify`. Rechazada: `toolchain-verify` ya ejecuta el audit; un step extra solo añadiría coste sin aportar regla.
- Elegida: nuevas reglas en `toolchain-audit.mjs`. Hereda el cableado existente a `prebuild-governance-complete` y se testea con `npm run test:scripts`.
- Rechazado además `mise doctor` y `mise install --dry-run` como gate: `doctor` es diagnóstico no bloqueante (`docs/learning/ci-cd/25-mise-toolchain.md`), y `--dry-run` sale con 0 salvo `--dry-run-code`.

**D2: Reglas por posición de comando**

- `npm-install`: coincide con `npm install` o `npm i` cuando es un comando real (inicio de línea de `run:`, o tras `;`, `&&`, `||`, `|`, `(`, backtick). No coincide dentro de cadenas entrecomilladas (p. ej. el mensaje `echo` de `lockfile-audit`, `ci.yml:2012`).
- `mise-install-unlocked`: coincide con `mise install` sin `--locked` en la misma línea (misma posición de comando).
- Las líneas de comentario ya se ignoran en el audit.

**D3: Documentación**

- `docs/CONTEXT-CICD.md`: nueva sección con la política (`mise install --locked`, `npm ci`), el inventario de gates de integridad y una fila en §3.3 para `toolchain-verify`.
- `docs/ci-cd/ci-cd-pipeline-empresarial.md`: puntero a la sección de CONTEXT-CICD (no un README nuevo).
- `npm ci` valida sha512 contra `package-lock.json`. Se documenta solo para los jobs que instalan dependencias (vía `setup-monorepo` o `npm ci` directo). No se afirma que todos los workflows lo usen.

## Risks / Trade-offs

- [Riesgo] Falso positivo en texto dentro de `run:`. → Mitigación: regla por posición de comando + test de regresión sobre `ci.yml:2012`.
- [Riesgo] Un workflow legítimo necesita `npm install`. → Mitigación: se añade una excepción documentada en la regla; no se desactiva el gate.

## Migration Plan

1. Escribir tests fallando para las dos reglas y el falso positivo (TDD).
2. Implementar las reglas en `toolchain-audit.mjs` y comprobar que el audit sigue en 0 violaciones sobre los workflows actuales.
3. Documentar en `docs/CONTEXT-CICD.md` y el puntero en `docs/ci-cd/ci-cd-pipeline-empresarial.md`.

## Rollback

Revertir el commit. Sin efectos secundarios: el audit vuelve a su comportamiento anterior.
