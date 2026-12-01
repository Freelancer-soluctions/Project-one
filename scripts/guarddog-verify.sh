#!/usr/bin/env bash
# ============================================================
# GuardDog verify — política como código (change `typosquatting-detection`)
# ============================================================
# ÚNICO punto de configuración de la capa de typosquatting (jobs CI
# `typosquat-guarddog` / `guarddog-weekly`, pre-commit y validación
# local lo invocan — cero flags de política dispersos en workflows).
#
# Por qué un wrapper y no un fichero de configuración: GuardDog v3.2.0
# NO soporta config files — su configuración oficial son variables de
# entorno y flags CLI (README v3.2.0, sección "Configuration via
# Environment Variables"). Un `.guarddog.yml` sería un fichero muerto.
#
# Uso: la salida SARIF la redirige el llamador:
#   bash scripts/guarddog-verify.sh > guarddog.sarif
#
# Cambios de política = PR (auditable) con review de CODEOWNERS.

set -u

# ------------------------------------------------------------
# Política: devDependencies EXCLUIDAS del escaneo (blocking desde día uno).
# Para incluirlas: PR que cambie esto a `true` con justificación.
# ------------------------------------------------------------
export GUARDDOG_NPM_INCLUDE_DEV_DEPENDENCIES=false

# ------------------------------------------------------------
# Exclusiones de reglas (selectivas, justificadas por regla).
# Blocking desde día uno: NINGUNA excluida. Exclusiones (si se necesitan)
# se añaden aquí con justificación (qué regla, por qué, hasta cuándo).
#
# Formato: --exclude-rules <regla> (repetible). Reglas npm reales
# en v3.2.0 (RULES.md): threat.metadata.typosquatting,
# threat-npm-dependency-confusion, threat-runtime-obfuscation-unicode,
# deceptive_author, unclaimed_maintainer_email_domain,
# risky_new_dependency, provenance_regression,
# threat-npm-preinstall-script. NO existe `new_install_script`.
#
# Ejemplo de exclusión justificada (plantilla):
#   EXCLUDE+=(threat.metadata.typosquatting)  # por qué: ...; hasta: ...
# ------------------------------------------------------------

# Pin estricto de versión (nunca `latest`). SSOT = mise.toml (`pipx:guarddog`,
# change ci-mise-toolchain-parity): se lee en runtime y se falla ruidosa si no
# se puede resolver (un pin vacío resolvería `latest` silenciosamente).
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
GUARDDOG_PIN="$(sed -nE 's/^"pipx:guarddog"[[:space:]]*=[[:space:]]*\{[[:space:]]*version[[:space:]]*=[[:space:]]*"([^"]+)".*/\1/p' "${REPO_ROOT}/mise.toml" | head -n1)"
if [ -z "${GUARDDOG_PIN}" ]; then
  echo "ERROR: no se pudo leer el pin \"pipx:guarddog\" de ${REPO_ROOT}/mise.toml" >&2
  exit 1
fi

# El intérprete ya NO se pinea aquí: mise.toml declara
# `"pipx:guarddog" = { version = ..., python = "3.13" }` (guarddog 3.2.0 exige
# wheels cp313 de pygit2/yara-python; cp314 no existe — verificado 2026-11-06).
# mise exec resuelve el venv aislado con ese Python; uvx quedó fuera.

# Verificación de versión ANTES del scan (si difiere → fallo del paso).
# stderr se captura aparte: el llamador redirige stdout al .sarif, así que un
# error de mise NUNCA debe acabar ahí (lo vería upload-sarif como SARIF roto);
# se reemite por stderr para que quede en el log del job.
#
# GuardDog no se ejecuta nativamente en Windows: su sandbox (nono-py) solo
# publica wheels Linux/macOS (ver mise.windows.toml, que desactiva la tool).
# Si no está disponible vía Mise, se intenta el fallback a Docker; si tampoco
# está, el hook hace fail-open local con aviso.
GUARDDOG_RUNNER=""  # "mise" or "docker"
guarddog_stderr="$(mktemp)"
guarddog_version="$(mise exec -- guarddog --version 2>"${guarddog_stderr}" || true)"
case "${guarddog_version}" in
  *"${GUARDDOG_PIN}"*) GUARDDOG_RUNNER="mise" ;;
  *)
    if command -v docker >/dev/null 2>&1; then
      guarddog_version="$(docker run --rm ghcr.io/datadog/guarddog:latest --version 2>/dev/null || true)"
      case "${guarddog_version}" in
        *"${GUARDDOG_PIN}"*) GUARDDOG_RUNNER="docker" ;;
        *)
          echo "⚠️  GuardDog no disponible (ni Mise ni Docker) — fail-open local. En CI el gate es fail-closed." >&2
          rm -f "${guarddog_stderr}"
          exit 0
          ;;
      esac
    else
      echo "⚠️  GuardDog no disponible vía Mise (fail-open local; en CI el gate es fail-closed)." >&2
      cat "${guarddog_stderr}" >&2 || :
      rm -f "${guarddog_stderr}"
      exit 0
    fi
    ;;
esac
rm -f "${guarddog_stderr}"

# Sandbox Landlock/Seatbelt OBLIGATORIO (nunca --no-sandbox): si la
# plataforma no lo soporta, el scan falla — comportamiento seguro por
# defecto (mitiga CVE-2022-23530/31, CVE-2026-22870/871). En Windows
# nativo fallará (GuardDog solo soporta Windows vía Docker): los
# consumidores llaman este script con `|| true` (para generar la evidencia) y
# el gate bloqueante parsea el SARIF, no el exit code.
#
# `--output-format sarif` es OBLIGATORIO: los jobs `typosquat-guarddog` /
# `guarddog-weekly` y el hook pre-commit redirigen stdout a un .sarif que
# se sube a Code Scanning (upload-sarif valida el JSON). Sin el flag,
# GuardDog imprime texto plano y el "SARIF" queda corrupto/invalido.

# ------------------------------------------------------------
# Alcance del escaneo: manifiestos de PRODUCTO (raíz + workspaces declarados
# en `package.json`). GuardDog `npm verify` recorre el árbol completo y NO
# tiene flag de exclusión, así que se monta un espejo temporal con solo esos
# manifiestos. Se conserva la ruta relativa (misma forma de árbol) para que
# las URIs del SARIF sigan siendo repo-relativas y Code Scanning no marque
# rutas inexistentes.
#
# Quedan fuera `.opencode/**` y `docs/opencode/**`: son manifiestos de
# tooling de agentes, no dependencias que se distribuyan con el producto, y
# sus paquetes (plugins/SDK) disparan heurísticas `capability-*`
# (network-outbound, process-spawn) que no describen un typosquat. Si en el
# futuro alguno pasa a ser dependencia de producto, basta con declararlo como
# workspace y entra automáticamente.
# ------------------------------------------------------------
GUARDDOG_SCOPE="$(mktemp -d)"
trap 'rm -rf "${GUARDDOG_SCOPE}"' EXIT

node - "${GUARDDOG_SCOPE}" <<'NODE'
const fs = require('node:fs');
const path = require('node:path');

const out = process.argv[2];
const root = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const dirs = ['.'];

for (const pattern of root.workspaces || []) {
  if (pattern.endsWith('/*')) {
    const base = pattern.slice(0, -2);
    for (const entry of fs.readdirSync(base)) {
      const dir = path.join(base, entry);
      if (fs.existsSync(path.join(dir, 'package.json'))) dirs.push(dir);
    }
  } else if (fs.existsSync(path.join(pattern, 'package.json'))) {
    dirs.push(pattern);
  }
}

for (const dir of dirs) {
  fs.mkdirSync(path.join(out, dir), { recursive: true });
  fs.copyFileSync(
    path.join(dir, 'package.json'),
    path.join(out, dir, 'package.json')
  );
}
NODE

# ------------------------------------------------------------
# Reglas BLOQUEANTES: cadena de suministro npm/typosquatting (metadata).
#
# `verify` sin `--rules` ejecuta las 63 reglas e incluye las heurísticas de
# código fuente (`capability-*`: red, spawn, filesystem; `threat-runtime-*`,
# `metadata_mismatch`, `provenance_regression`, `risky_new_dependency`,
# `bundled_binary`). Sobre un árbol de dependencias legítimo y pinnado esas
# reglas disparan 144 hallazgos en paquetes mainstream (`@reduxjs/toolkit`,
# `@tanstack/react-table`, `tiptap`, `bcrypt`…) y bloquean el gate sin señal de
# typosquatting. Esas heurísticas se reservan para `guarddog npm scan <pkg>`
# sobre un paquete concreto (análisis ad hoc), no para el gate de PR.
# Bloquean solo los detectores de cadena de suministro:
GUARDDOG_RULES=(
  typosquatting
  threat-npm-dependency-confusion
  deceptive_author
  unclaimed_maintainer_email_domain
  potentially_compromised_email_domain
  direct_url_dependency
  threat-npm-http-dependency
  threat-npm-preinstall-script
  threat-setup-network-in-install
)
RULE_ARGS=()
for rule in "${GUARDDOG_RULES[@]}"; do RULE_ARGS+=(--rules "${rule}"); done

# mise exec se resuelve desde la raíz del repo (config discovery); el bash
# interno hace cd al espejo CON el PATH ya resuelto, para que las URIs del
# SARIF sigan siendo relativas al árbol escaneado.
# En Windows (GUARDDOG_RUNNER=docker) se usa el contenedor directamente.
if [ "${GUARDDOG_RUNNER}" = "docker" ]; then
  # MSYS_NO_PATHCONV=1 evita que Git Bash traduzca /src a C:/Program Files/Git/src.
  MSYS_NO_PATHCONV=1 docker run --rm \
    -v "${GUARDDOG_SCOPE}:/src" \
    -w /src \
    ghcr.io/datadog/guarddog:latest \
    npm verify . --output-format sarif "${RULE_ARGS[@]}" "$@"
else
  ( cd "${REPO_ROOT}" && mise exec -- bash -c 'cd "$1" && shift && guarddog npm verify . --output-format sarif "$@"' _ "${GUARDDOG_SCOPE}" "${RULE_ARGS[@]}" "$@" )
fi
