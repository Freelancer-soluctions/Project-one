# Design

## Context

El monorepo usa npm workspaces con `package-lock.json` en la raíz. El `.npmrc` raíz no declara `registry` explícitamente (usa el default de npm). El lockfile hoy resuelve 100% a `registry.npmjs.org`.

## Goals / Non-Goals

**Goals:**

- Hacer explícita la fuente de dependencias en `.npmrc`.
- Añadir un gate CI que detecte desviación de registry en el lockfile.

**Non-Goals:**

- No introducir registro privado ni scopes.
- No cambiar el gestor de paquetes.

## Decisions

**D1: Check basado en grep del lockfile**

- Alternativa considerada: usar `npm config get registry` + `npm ci --dry-run`. Rechazada por ser más lento y menos determinista.
- Rationale: un `grep` del lockfile por `"resolved": "https://..."` es rápido y auditable.

**D2: Excluir `git+`, `file:` y paths de workspace del check**

- Rationale: dependencias de git o locales no pasan por el registry y no deben disparar el gate. Los workspaces del monorepo resuelven a paths relativos (`apps/client`, `apps/server`, `e2e`) y son legítimos.
- Regla concreta: solo se considera desviación un `resolved` que sea una URL absoluta (`https://...`) distinta de `https://registry.npmjs.org/`. Los valores no-URL (paths relativos de workspace) se aceptan.

**D3: Placement — step dentro del job `lockfile-audit` existente**

- Alternativa considerada: job nuevo `registry-integrity`. Rechazada porque duplicaría checkout/permissions y el agregador ya cablea `lockfile-audit` a `prebuild-security-complete` (`ci.yml` ~L1985).
- Rationale: un step adicional dentro de `lockfile-audit` reutiliza el `if: needs.repo-discovery.outputs.lockfile == 'true'`, el checkout y la wiring al agregador existentes, sin tocar `prebuild-security-complete.needs`.

## Risks / Trade-offs

- [Riesgo] Falsos positivos si se añade una dependencia de git. → Mitigación: excluir `git+`, `file:` y paths de workspace.
- [Riesgo] Falsos negativos si se reescribe `resolved` sin validar `integrity` → el gate detecta drift de fuente, no sustituye a `npm audit`/OSV.
- [Riesgo] Solapamiento con `lockfile-audit` → se implementa como step dentro de ese job para evitar duplicación.

## Migration Plan

1. Añadir `registry=https://registry.npmjs.org/` a `.npmrc` raíz.
2. Añadir job `registry-integrity` en `ci.yml` con un step que verifique que todas las URLs `resolved` del lockfile apuntan a `registry.npmjs.org`.
3. Documentar en `docs/CONTEXT-CICD.md`.

## Rollback

Revertir el commit. Sin efectos secundarios.
