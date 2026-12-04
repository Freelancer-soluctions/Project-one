# 25 — Toolchain de lint/seguridad con Mise

> Change `ci-mise-toolchain-parity`. Fuente de verdad: `mise.toml` (pins) +
> `mise.lock` (checksums por plataforma). `.tool-versions` y
> `scripts/install-lint-tools.sh` están **deprecados** y se eliminarán tras
> dos semanas de operación estable.

## 1. Qué es y por qué

Mise instala las herramientas de lint/seguridad (gitleaks, checkov, hadolint,
actionlint, zizmor, semgrep, guarddog) con versiones exactas y checksums. El
mismo pin sirve para tu máquina, los hooks de Husky y los jobs de CI. Así
ya no hay "en mi máquina funciona": local y CI resuelven el mismo binario.

Runtime de Node y Python **no** se migra todavía: `.nvmrc` sigue siendo el
SSOT de Node. `mise.toml` lo declara solo por paridad, y el job
`toolchain-verify` comprueba que ambos coinciden.

## 2. Onboarding (un comando)

```bash
# 1. Instala mise (ver sección 4 por plataforma)
# 2. Desde la raíz del repo:
mise install --locked
# 3. Verifica
mise ls --current --missing   # no debe listar nada
mise doctor                   # diagnóstico de shims, trust y backends
```

`--locked` falla si falta una entrada o un checksum en `mise.lock`. Nunca
resuelve versiones "a ojo": si algo no cuadra, falla con un error explícito.

## 3. Uso diario

| Acción                                             | Comando                               |
| -------------------------------------------------- | ------------------------------------- |
| Ejecutar una herramienta pineada                   | `mise exec -- semgrep --version`      |
| Ver qué versión está activa                        | `mise ls --current`                   |
| Comprobar drift `mise.toml` ↔ `mise.lock`          | `mise lock --check`                   |
| Auditar workflows (sin invocaciones fuera de Mise) | `node scripts/ci/toolchain-audit.mjs` |

Los hooks ya usan Mise:

- `pre-commit`: checkov, hadolint, actionlint, zizmor, gitleaks, guarddog.
- `pre-push`: comprobación de herramientas instaladas, typecheck, boundaries,
  SAST y tests acotados.

**Cambiar una versión:** edita `mise.toml`, ejecuta `mise lock --platform
linux-x64,linux-arm64,macos-x64,macos-arm64,windows-x64`, revisa el diff de
`mise.lock` y abre PR. Nunca edites `mise.lock` a mano.

## 4. Instalación por plataforma

| Plataforma | Instalación de mise                                       | Ruta de datos/caché                    |
| ---------- | --------------------------------------------------------- | -------------------------------------- |
| Windows    | `winget install jdx.mise` o `scoop install mise`          | `%LOCALAPPDATA%\mise`                  |
| macOS      | `brew install mise`                                       | `~/.local/share/mise`, `~/.cache/mise` |
| Linux      | `curl https://mise.run \| sh` (o el paquete de tu distro) | `~/.local/share/mise`, `~/.cache/mise` |

En Windows, GuardDog está desactivado por `mise.windows.toml`
(`disable_tools = ["pipx:guarddog"]`): su sandbox solo publica wheels Linux y
macOS. Su escaneo en Windows va vía Docker y el hook `pre-commit` es fail-open.

## 5. Políticas: backends y confianza

- **`enable_backends = ["core", "aqua", "pipx"]`** (en `mise.toml`): solo se
  permiten estos backends. `aqua` da binarios precompilados con checksums;
  `pipx` instala paquetes Python aislados. No añadas otros backends sin PR
  revisado.
- **Trust model:**
  - _normal_ (por defecto): mise confía en el `mise.toml` de la raíz.
  - _paranoid_ (opt-in por desarrollador): cada cambio de config requiere
    confirmación explícita. Úsalo si trabajas con forks no confiables.
  - `trusted_config_paths` marca la raíz; `ignored_config_paths` excluye
    worktrees temporales y `.tool-versions`.
- **CODEOWNERS:** `mise.toml`, `mise.lock` y `.husky/` requieren revisión del
  equipo de devops.

## 6. Air-gapped (red restringida)

Mirror interno: Nexus, Artifactory o Harbor, con los artefactos de `mise.lock`
replicados.

1. En una máquina **con red**, genera la caché semilla:

   ```bash
   mise install --locked
   cp -R ~/.cache/mise/downloads-cas ./mise-seed/
   ```

   (En Windows la ruta equivalente está bajo `%LOCALAPPDATA%\mise`.)

2. Transfiere `mise-seed/` al entorno aislado y, allí:

   ```bash
   scripts/mise-bootstrap.sh ./mise-seed           # siembra + instala
   scripts/mise-bootstrap.sh ./mise-seed --dry-run  # solo muestra qué haría
   ```

3. El script usa `MISE_OFFLINE=1` y `MISE_LOCKED=1`: si falta un artefacto,
   falla en lugar de descargar.

Para CI con mirror, apunta mise al mirror en lugar de Internet. La caché de
GitHub Actions cachea solo `downloads-cas` (verificado por checksum), nunca
`installs`.

## 7. Troubleshooting

| Síntoma                                                    | Causa probable                               | Solución                                                              |
| ---------------------------------------------------------- | -------------------------------------------- | --------------------------------------------------------------------- |
| `mise install --locked` falla con "missing checksum"       | `mise.lock` no tiene tu plataforma           | Pide regenerar el lock con todas las plataformas (sección 3)          |
| `mise lock --check` falla en CI                            | `mise.toml` cambió sin regenerar `mise.lock` | Regenera el lock y commitea ambos                                     |
| Hook `pre-commit` dice "not installed via mise — skipping" | Herramienta no instalada en local            | `mise install --locked`. En CI el mismo gate es bloqueante            |
| `mise doctor` avisa de shims o trust                       | Config no confiada o shims sin activar       | Sigue el mensaje de `mise doctor`; revisa `trusted_config_paths`      |
| Windows: no encuentra la herramienta                       | Shims no en PATH                             | Reinicia la terminal tras `mise activate` o usa `mise exec -- <tool>` |
| Air-gapped: `mise install` intenta red                     | Falta `MISE_OFFLINE=1`                       | Usa `scripts/mise-bootstrap.sh`, que lo fija                          |

## 8. Rollback

Si Mise falla en CI, el job falla (no hay fallback silencioso). El rollback
es **revertir el PR** que introduce Mise. Los archivos legacy (`.tool-versions`,
`scripts/install-lint-tools.sh`) se eliminaron en la tarea 7.5: la migración
está completa y Mise es el único SSOT. El fallback asdf ya no está disponible.
