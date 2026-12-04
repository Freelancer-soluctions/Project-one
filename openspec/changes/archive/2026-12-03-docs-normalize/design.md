# Design

## Strategy

1. **Auto-fix primero**: ejecutar `npx markdownlint --fix` con la config versionada para corregir reglas fijables (MD009, MD010, MD012, MD030, MD031, MD032, MD047, MD058, etc.).
2. **Edición manual por lotes**: para MD013 (líneas >120) y las reglas no fijables (MD040, MD052, MD046, MD056, MD051), editar los archivos agrupando por directorio para mantener coherencia.
3. **Vale E201**: el `BlockIgnores` de `.config/.vale.ini` ya excluye los `---` iniciales del parseo de front-matter; no se toca contenido.
4. **Grandfathering**: se retira el bloque completo de `.config/.markdownlintignore` cuando los 178 `.md` de `docs/` están en 0.

## Non-Goals

- No eliminar ni fusionar documentos (scope de `docs-cleanup`).
- No cambiar el contenido semántico de los docs; solo formato y prosa.

## Verification

- `npm run docs:check` retorna 0.
- `mise exec -- npm run docs:vale` retorna 0.
- `.config/.markdownlintignore` reducido a exclusiones legítimas (node_modules, dist, etc.).
- Integridad de contenido: comparación de URLs y vocabulario contra el estado previo (backup del árbol) → 0 URLs perdidas.

## Deviations

Desviaciones respecto al plan original del proposal (los números del proposal, ~614/~317, se midieron con el
grandfathering activo; sin él la línea base real es **6005** hallazgos).

- **D1 — Lenguaje de fences (MD040, 400 bloques)**: se etiquetó todo como `text`, salvo los bloques que parsean como
  JSON (`json`). La inferencia heurística etiquetaba prosa como `yaml`/`bash` y producía resaltados incorrectos.
- **D2 — MD046 fijado a `fenced`** en `.config/.markdownlint.json`: el estilo "consistente" por archivo es no
  determinista con ediciones futuras; solo había 2 bloques indentados en todo el corpus.
- **D3 — MD049 fijado a `underscore`** en `.config/.markdownlint.json`: Prettier (gate del repo) normaliza `*énfasis*`
  a `_énfasis_` y MD049 en modo "consistent" exigía asterisco según el primer énfasis de cada documento, con lo que
  ambos gates se contradecían. Con el estilo explícito, markdownlint y Prettier coinciden.
- **D4 — Citas numéricas escapadas (MD052, 102 casos)**: `[1][2]` → `\[1\]\[2\]`. Son marcadores de bibliografía sin
  definición de enlace; escaparlos deja el render idéntico (paridad semántica) y el linter limpio sin inventar referencias.
- **D5 — H1 de sección demotados a H2 (MD025)**: sin cascada, porque MD025 solo mira el H1.
- **D6 — `docs/security/SECURITY.md`**: se eliminó un bloque de 69 líneas **duplicado byte a byte** (547-615 == 616-684,
  sin pérdida de información) y se anidaron 37 subsecciones bajo sus 4 contenedores H2. Excepción al guardrail de no
  eliminación: deduplicación de bloque byte-idéntico únicamente; verificada por comparación byte a byte y por ausencia
  de pérdida semántica (task 5.4).
- **D7 — Anclas y TOC (MD051, 21 casos)**: TOC de `docs/modules/warehouse.md` regenerado desde sus 15 headings reales
  (20 entradas, 14 rotas); anclas de `ci-cd-pipeline-empresarial.md` actualizadas al texto vigente de los headings; se
  eliminó la entrada muerta `#16 Conclusions` del TOC de `agent-architecture-analysis.md`.
- **D8 — Excepciones MD013 puntuales (7 sitios)**: tokens atómicos > 120 caracteres (rutas de URL, identificadores)
  que no se pueden partir; se documentan con `<!-- markdownlint-disable-line MD013 -->` en la misma línea:
  `pre-merge-gates-governance.md:550`, `workflows-mantenimiento-guia.md:619`, `modules/auth.md:1064`,
  `modules/settings.md:140`, `CONTEXT-CICD.md` (heading §29), `01-git-y-yaml.md:781`, `05-husky-git-hooks.md:555`.
- **D9 — Enlaces de referencia**: enlaces inline con URL y texto larguísimos se convirtieron a `[texto][label]` +
  definición al final (`01-git-y-yaml.md`, `05-husky-git-hooks.md`), porque no hay forma de cumplir 120 columnas con
  un destino largo inline.
- **D10 — Reenumeración MD029 en listas interrumpidas (2 sitios)**: `api-rest-design-analysis.md` (10/11/12 → 1/2/3) y
  la lista de referencias de `ci-cd-pipeline-empresarial.md` (…93/94… → secuencia desde 1). El `--fix` normaliza el
  prefijo y MD029 no admite el número original en una lista que el parser considera nueva; el contenido de los ítems es
  idéntico.
- **D11 — Docs estructuralmente corruptos reparados** (el contenido dejaba de renderizarse):
  `14-preview-environments-yml.md` (6 bloques de 4 backticks normalizados; la §5.4 dejó de renderizarse como código),
  `agent-architecture-analysis.md` (fence ` ````text ` que se tragaba ~150 líneas), `testing-architecture.md` (H1
  indentado 4 espacios que CommonMark leía como código), y tablas con filas "pegadas" o separadores de más en
  `avanzado-README.md`, `license-policy.md` y `23-ci-enterprise-reference-pipeline.md` (filas restauradas).
- **D12 — Glob de `docs:check` en Windows**: `"docs/**/*.md"` no expande de forma fiable con markdownlint-cli 0.50 en
  Git Bash/Windows (0 archivos, exit 0 silencioso), mientras que en Linux/CI sí. La verificación se hizo con la lista
  explícita de los 178 `.md` trackeados; el script del gate no se cambió. Trabajo pendiente: documentar la lista
  explícita como comando canónico local o corregir el script.
- **D13 — `prettier --write` sobre `docs/`**: el reflow manual dejó continuaciones de listas con indentación no
  canónica; se ejecutó Prettier (gate de formato del repo) y después se re-verificó markdownlint, sin hallazgos.
