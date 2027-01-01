---
name: rea
description: >
  Reverse Engineer Anything (REA) — instalación, configuración y uso en OpenCode
  y fuera de él. Herramienta de ingeniería inversa para agentes de IA (CLI + MCP
  server + skill compartida). Usar cuando se necesite analizar apps, binarios o
  landing pages (locales o remotas vía browser CDP), instalar REA en OpenCode,
  configurar el plugin @heretek-ai/opencode-rea, o evaluar REA frente a otras
  herramientas de análisis.
license: MIT
metadata:
  author: project-one
  version: '1.0'
---

# REA — Reverse Engineer Anything

Herramienta de ingeniería inversa dirigida a agentes de IA. Permite inspeccionar
apps, binarios y páginas web localmente y devolver evidencia (funciones, llamadas
de red, desensamblado, DOM, scripts). Se expone como **servidor MCP + CLI + skill
compartida**. No es un plugin nativo de OpenCode.

- **Repo oficial**: `morluto/rea` (MIT, TypeScript)
- **Paquete npm**: `rea-agents` (v7.2.0, ~1.2M descargas/mes, SLSA provenance)
- **Web**: https://rea.tools

## Qué es y qué NO es

- **Es**: CLI + MCP server + skill para reverse engineering local.
- **No es**: plugin nativo de OpenCode, framework de OpenCode, ni herramienta de
  auditoría de calidad (performance, SEO, seguridad de headers).

## Requisitos previos

- Node.js: `^22.23.4 || ^24.22.1 || >=26.12.1`
- Motores de análisis opcionales: Hopper, Ghidra, IDA, Binary Ninja, Kuna
  (REA funciona solo con archivos, pero el análisis profundo necesita uno).
- Instalar **solo** desde `morluto/rea`, `rea.tools` o el paquete npm `rea-agents`.

## Instalación base (fuera de cualquier agente)

```bash
npx rea-agents setup          # instalación base
npx rea-agents@latest setup   # actualizar
```

Alternativas: instalación global vía `install.sh` (revisar con `less` antes;
usar tags fijos, no `main`), Nix/NixOS, o ejecución desde un checkout.

Validar: `rea doctor --json`

## Instalación en OpenCode

Dos piezas, en este orden:

### 1. Registrar el MCP (oficial)

```bash
npx rea-agents setup   # elegir cliente "opencode"
# o directamente:
rea setup --client opencode
```

- Hace backup de la config existente.
- Añade el servidor MCP `rea` + skill `reverse-engineer-anything`.
- **Reiniciar el agente después.**
- Validar: `rea doctor --client opencode --json`

### 2. Plugin opcional de terceros (no oficial)

```bash
opencode plugin add @heretek-ai/opencode-rea   # v0.1.2
```

- Registra skills, agentes, comandos (`/rea-doctor`, `/rea-bootstrap`), tools
  `rea_readiness` y `rea_bootstrap_stack`.
- Opciones: `server` (default `"rea"`), `runtime` (`ask|allow|deny`, default `ask`),
  `codemode`.
- **No registra MCP** — solo lee vía `ctx.mcp.list()`.
- Peer dependency: `@opencode/plugin@^2` (probado con CLI 2.0.26; necesita ≥2.0.32
  para `permission.assert`).

⚠️ El plugin es de un tercero no afiliado a OpenCode (`Heretek-AI`). Ejecuta
`npx skills add`, `npm install --global @aerovato/operator-helper` y
`opencode plugin add @rphang/opencode-workflows` vía bootstrap (pide permiso antes
de cada paso). **Revisar el código fuente antes de instalar.**

Alternativa no oficial: `rea-shim` (npm v0.6.0) — launcher MCP de una línea.

## Análisis de landing pages en internet

REA **no acepta una URL remota como target directo** (no existe `rea analyze https://...`).
Es local-only: siempre analiza en tu máquina. Pero **sí puede analizar landing pages
en internet**, siempre a través de un **browser local**.

### Opción A — CDP (Chrome en tu máquina, página remota)

```bash
# Lanza Chrome con puerto de depuración apuntando a la landing
google-chrome --remote-debugging-port=9222 --user-data-dir=/tmp/rea-chrome https://ejemplo.com/

# En REA
rea list-browser-targets http://127.0.0.1:9222
rea inspect-web-page http://127.0.0.1:9222 TARGET_ID --observation-ms 5000 --json
```

- `inspect_web_page` captura DOM, árbol de accesibilidad, scripts (fuentes opcionales),
  recursos, red, console, WebSocket, workers, storage.
- Exportar scripts: `export_web_scripts` → `analyze-web-bundle` (análisis estático:
  chunk edges, rutas, endpoints candidatos, fingerprints de vendor, source maps).
- El endpoint CDP **siempre debe ser loopback** (`127.0.0.1:9222`); hosts remotos
  se rechazan explícitamente.

### Opción B — `capture-browser-scenario` (modo launch)

Arranca un Chromium headless local (Playwright empaquetado en REA) con `start_url`
remoto:

- Acepta `start_url` HTTP(S) explícito (puede ser dominio remoto).
- Registra acciones declarativas (click, wait, goto), screenshots, DOM, accesibilidad,
  red y storage.
- Modo `connect` (CDP loopback) o `launch` (Chromium headless por defecto).
- Restricción: los request steps solo envían al origen del `start_url`.

## Tipos de target soportados

Binarios nativos, JS/Electron, **websites** (estructura de página, scripts, red,
screenshots — requiere Chrome), HAR/SAZ, .NET, JVM/JAR, APK Android, firmware,
SQLite, WASM, procesos (Frida/GDB), etc. (~60 filas en `supported-targets.md`).

## Lo que REA NO cubre (complementar)

- Performance, SEO, headers de seguridad, detección de stack → Lighthouse/PageSpeed,
  Wappalyzer/BuiltWith, securityheaders.com.
- REA es para _reverse engineering_ (cómo funciona por dentro), no auditorías de calidad.

## Seguridad y legal

- Instalar **solo** desde `morluto/rea`, `rea.tools` o el paquete npm `rea-agents`.
- `install.sh` no verifica firma; revisar con `less` y usar tags de release fijos.
- REA rechaza uso no autorizado y exige licencias propias para IDA Pro/Hopper/JEB.
- El disclaimer exige uso legítimo: _"REA is for lawful research, education,
  interoperability, software preservation, and analysis of software you own or are
  authorized to examine."_ Analizar landing pages de terceros requiere autorización.
- Las capturas (DOM, scripts, red, storage) pueden contener datos sensibles de sesión.

## Flujo recomendado para analizar una landing page

1. Lanza Chrome con `--remote-debugging-port=9222` apuntando a la landing remota.
2. Usa `inspect-web-page` + `export_web_scripts` + `analyze-web-bundle` para sacar
   estructura, scripts y endpoints.
3. Complementa con Lighthouse/Wappalyzer para diseño/stack/perf.
4. Asegúrate de tener autorización sobre las páginas que analices.

## Fuentes

- https://github.com/morluto/rea (README, supported-targets)
- https://raw.githubusercontent.com/morluto/rea/main/docs/getting-started/installation.md
- https://raw.githubusercontent.com/morluto/rea/main/docs/reference/supported-targets.md
- https://raw.githubusercontent.com/morluto/rea/main/docs/guides/web/browser-observation.md
- https://raw.githubusercontent.com/morluto/rea/main/docs/guides/web/browser-scenario-contract.md
- https://rea.tools / https://rea.tools/get-started/ / https://rea.tools/guides/browser/
- https://www.npmjs.com/package/rea-agents (v7.2.0, engines)
- https://github.com/Heretek-AI/opencode-rea (README, v0.1.2)
- https://www.npmjs.com/package/@heretek-ai/opencode-rea
- https://www.npmjs.com/package/rea-shim (v0.6.0, no oficial)
- https://opencode.ai/docs/plugins/ (docs oficiales de plugins OpenCode V2)
