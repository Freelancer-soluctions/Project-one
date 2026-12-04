# Proposal

## Why

El gate de validación de documentación (`docs-validation`) es ahora bloqueante y usa la configuración versionada (`.config/.markdownlint.json` + `.config/.markdownlintignore`, `.config/.vale.ini`). Sin embargo, el inventario legacy de `docs/` acumulaba ~604 hallazgos de markdownlint (MD013, MD034, etc.) y errores de Vale (E201 por front-matter `---`); tras la normalización el gate reporta 0 hallazgos (178 `.md`) y 0 errores de vale (181 archivos). Estos hallazgos impiden que el gate sea verde y obligan a mantener grandfathering en `.markdownlintignore`. Normalizar el contenido existente (sin eliminar información) permite levantar el grandfathering y hacer el gate verdaderamente bloqueante para todo el árbol de docs.

## What Changes

- Ajustar formato de los archivos `.md` existentes para cumplir las reglas de `.config/.markdownlint.json` (longitud de línea 120, URLs entre `<...>` o enlaces, espaciado, etc.) usando `markdownlint --fix` + edición manual.
- Resolver los errores de Vale E201 (bloques `---`) sin eliminar contenido: convertir reglas horizontales problemáticas o excluir del scope de Vale.
- No se elimina ni fusiona ningún documento (eso es scope de `docs-cleanup`).

## Capabilities

### New Capabilities

- (none)

### Modified Capabilities

- (none)

## Impact

- Archivos afectados: todos los `.md` bajo `docs/` no ignorados (ver `.config/.markdownlintignore`).
- Configuración: `.config/.markdownlintignore` se irá vaciando de grandfathering a medida que se normalicen archivos.
- CI: el job `docs-validation` pasará de rojo a verde una vez completada la normalización.

## Notes

- Este change es de documentación/tooling; no cambia requisitos. Se marca `skip_specs: true` en `.openspec.yaml`.
- **Guardrail explícito**: este change NO elimina, renombra ni fusiona ningún documento existente. Solo normaliza formato y prosa para cumplir las reglas de `.config/.markdownlint.json` y `.config/.vale.ini`. Cualquier eliminación/fusión de docs corresponde al change `docs-cleanup`, no a este.
