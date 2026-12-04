# Tasks

## 1. Auto-fix

- [x] 1.1 Ejecutar `npx markdownlint --fix --config .config/.markdownlint.json` sobre el árbol completo. Línea base medida **sin grandfathering** (178 `.md`): **6005 hallazgos** (MD013 4267, MD034 779, MD040 400, MD052 102, MD029 75, MD051 21, MD025 30, MD024 8, …). El `--fix` resolvió lo fijable: MD034, MD022, MD029, MD031, MD032, MD047, MD049, MD058, MD060, MD012, MD004, MD018, MD030, MD037.
- [x] 1.2 Re-ejecutar y registrar archivos restantes con hallazgos — verificar: `npm run docs:check` lista los archivos pendientes. Resto no fijable: MD013 (reflow), MD040 (lenguaje en fences), MD052 (citas), MD051 (anclas), MD025/MD024 (jerarquía), MD046/MD056 (tablas y bloques), MD028 (citas contiguas).

## 2. Normalización markdownlint (por lotes)

- [x] 2.1 Normalizar `docs/requirements-engineering/**` (TEMPLATE.md, etc.) — MD013, MD034.
- [x] 2.2 Normalizar `docs/backend/**`, `docs/frontend/**`, `docs/architecture/**`.
- [x] 2.3 Normalizar `docs/learning/**` (excluidos por grandfathering hasta normalizar).
- [x] 2.4 Normalizar `docs/product/**`, `docs/notes/**`, `docs/traceability/**`.
- [x] 2.5 Normalizar raíz `docs/*.md` (`application-context.md`, `requirements-engineering-flow.md`, etc.).
- [x] 2.6 Resolver MD040 (400 fences sin lenguaje), MD052 (102 citas `[n]`), MD046/MD056 (bloques y tablas), MD025/MD024 (jerarquía de headings) y MD051 (anclas de TOC) según las desviaciones D1–D10 de `design.md`.

## 3. Normalización vale (E201 y prosa)

- [x] 3.1 Resolver E201 en archivos con `---` inicial: el `BlockIgnores` de `.config/.vale.ini` ya los excluye del parseo de front-matter; verificado con `vale` (0 hallazgos). No fue necesario tocar los delimitadores ni el contenido.
- [x] 3.2 Corregir hallazgos de ortografía reportados por vale (minAlertLevel=error): `Vale.Spelling` y `Vale.Terms` están desactivados por diseño (fase 1), por lo que no hay ortografía que corregir; `Vale.Repetition` y el parseo de front-matter quedan limpios.

## 4. Grandfathering

- [x] 4.1 Retirar de `.config/.markdownlintignore` cada archivo normalizado — se retiró el bloque completo (67 archivos + `docs/learning/ci-cd/` + `docs/opencode/`) de una vez, porque el árbol entero quedó en 0.
- [x] 4.2 Verificar que `.markdownlintignore` solo contenga exclusiones legítimas (node_modules, dist, build, coverage, storybook-static, .github/styles, reports, lockfiles, generated). Confirmado: 11 patrones, todos rutas no-doc.

## 5. Verificación final

- [x] 5.1 `npm run docs:check` retorna 0 — verificado además con lista explícita de los 178 `.md` (el glob `"docs/**/*.md"` no expande en Windows; ver D12 en `design.md`).
- [x] 5.2 `mise exec -- npm run docs:vale` retorna 0 — `✔ 0 errors, 0 warnings and 0 suggestions in 181 files`.
- [x] 5.3 `openspec validate docs-normalize` pasa.
- [x] 5.4 Integridad de contenido verificada contra el estado previo: 0 URLs perdidas y vocabulario completo salvo los casos justificados (TOC regenerado y reenumeración MD029, ver D7 y D10); incluye D6 (deduplicación byte-idéntica de `SECURITY.md`), D7 (TOC regenerado) y D10 (renumeración).
- [x] 5.5 Verificar que no se eliminó ni renombró ningún archivo bajo `docs/` (`git diff --name-status` sin entradas `D`/`R` en `docs/`). ✅
