#!/usr/bin/env bash
# Bootstrap de Mise para entornos air-gapped (change ci-mise-toolchain-parity,
# tarea 4.2). Pre-siembra la caché `downloads-cas` (artefactos verificados por
# checksum) desde un directorio local/mirror y después instala con `--locked`
# sin tocar la red (MISE_OFFLINE=1).
#
# Uso:
#   scripts/mise-bootstrap.sh <dir-cache-semilla> [--dry-run]
#
# <dir-cache-semilla>: copia de ~/.cache/mise/downloads-cas generada en una
# máquina con red (o descargada de Nexus/Artifactory/Harbor). Debe contener
# los artefactos de mise.lock; si falta alguno, mise install falla (no drift).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

SEED="${1:-}"
DRY_RUN="${2:-}"

if [ -z "$SEED" ]; then
  echo "Uso: $0 <dir-cache-semilla> [--dry-run]" >&2
  exit 2
fi
if [ ! -d "$SEED" ]; then
  echo "❌ Directorio semilla no existe: $SEED" >&2
  exit 1
fi

CACHE_DIR="${MISE_CACHE_DIR:-${XDG_CACHE_HOME:-$HOME/.cache}/mise}"
TARGET="$CACHE_DIR/downloads-cas"

echo "🌱 Pre-sembrando downloads-cas: $SEED -> $TARGET"
if [ "$DRY_RUN" = "--dry-run" ]; then
  echo "   (dry-run: no se copia ni se instala nada)"
  echo "   MISE_OFFLINE=1 MISE_LOCKED=1 mise install --locked"
  exit 0
fi

mkdir -p "$TARGET"
cp -R "$SEED"/. "$TARGET"/

if ! command -v mise >/dev/null 2>&1; then
  echo "❌ mise no está instalado: instálalo desde el mirror interno y repite." >&2
  exit 1
fi

echo "🔒 Instalando desde mise.lock sin red (MISE_OFFLINE=1)..."
MISE_OFFLINE=1 MISE_LOCKED=1 mise install --locked
echo "✅ Toolchain listo en modo air-gapped. Verifica con: mise doctor"
