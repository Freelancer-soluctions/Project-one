# Design

## Context

Este change implementa oasdiff como gate bloqueante en el pipeline CI/CD de Project One. El spec OpenAPI (`apps/server/openapi.yaml`, OpenAPI 3.1.0, version 1.0.0) ya está commiteado en main y se genera determinísticamente desde anotaciones `@openapi` (swagger-jsdoc). El job `api-contract` (Spectral) ya valida la calidad estática del spec y está cableado al agregador `prebuild-quality-complete`. oasdiff se añade como un job complementario que detecta breaking changes entre la base (origin/main) y la revisión (HEAD).

## Goals / Non-Goals

**Goals:**

- Implementar oasdiff como gate bloqueante desde el día 1 (`fail-on: ERR`).
- Crear `.oasdiff.yaml` en la raíz con la política versionada.
- Añadir job `api-breaking-changes` en ci.yml, path-scoped a `server` + `pull_request`.
- Cablear el job al agregador `prebuild-quality-complete`.
- Comentar en el PR con los cambios detectados.
- Subir evidencia (report) como artifact atestable.
- Actualizar documentación (doc 23.3, CONTEXT-CICD.md).

**Non-Goals:**

- No cambiar Spectral ni `api-contract`.
- No añadir segunda invocación con `MISSING-VERSION-BUMP` (fase 2).
- No subir a `fail-on: WARN` inicialmente.
- No adoptar oasdiff Pro.
- No modificar el name congelado `Prebuild Quality Complete` ni el ruleset.

## Decisions

### D1: Gate bloqueante desde el día 1 con `fail-on: ERR`

**Decisión:** `fail-on: ERR` (breaking definitivo) como umbral inicial. Gate bloqueante = step sin `continue-on-error` + job en `needs` del agregador + agregador estricto.

**Rationale:** Minimiza ruido inicial (solo cambios que definitivamente rompen clientes). Permite subir a `WARN` cuando la deuda baje. El agregador `prebuild-quality-complete` ya es estricto (cualquier `≠ success` falla).

**Alternativas:** `fail-on: WARN` (demasiado ruidoso para día 1), `MISSING-VERSION-BUMP` (política de versionado, no de breaking; se añade en fase 2).

### D2: Política en `.oasdiff.yaml` (precedencia input > yaml > defaults)

**Decisión:** Crear `.oasdiff.yaml` en la raíz con `fail-on: ERR`. El input de la action (`with: fail-on`) tiene precedencia sobre el yaml.

**Rationale:** Garantiza consistencia entre local y CI. El desarrollador puede ejecutar `oasdiff breaking` localmente y obtener el mismo resultado.

### D3: Spec base via git ref (`origin/main:path`)

**Decisión:** Usar `base: 'origin/${{ github.base_ref }}:apps/server/openapi.yaml'` y `revision: 'HEAD:apps/server/openapi.yaml'`. Guard de spec base ausente con `git cat-file -e`.

**Rationale:** oasdiff ejecuta `git show` internamente; no hace falta temp files. El spec ya está commiteado en main. El guard maneja el caso "primera vez" (exit 102 si no existe).

**⚠️ CRÍTICO (C2):** Requiere paso previo `git fetch --depth=1 origin ${{ github.base_ref }}` (o `fetch-depth: 0` en checkout). Sin este fetch, `origin/main` no existe en el runner → el guard siempre devuelve `exists=false` → oasdiff se salta → gate inoperante en silencio. Precedente: `api-contract` usa `fetch-depth: 0` (ci.yml:2970).

### D4: Job path-scoped a `server` + `pull_request`

**Decisión:** `if: needs.repo-discovery.outputs.server == 'true' && github.event_name == 'pull_request'`. Incluido en `needs` de `prebuild-quality-complete` con tolerancia a skip (como `api-contract`).

**Rationale:** Solo se ejecuta cuando hay cambios en server. Fuera de PRs de server, el job se salta y el agregador lo tolera.

**⚠️ CRÍTICO (C1):** La tolerancia a skip NO es automática. Requiere registrar `api-breaking-changes` en `SERVER_JOBS` de `scripts/ci/quality-aggregator-verdict.mjs` (línea 44) y añadir caso al test `quality-aggregator-verdict.test.mjs`. Sin esto, el agregador falla en PRs de solo-cliente (fail-closed: unknown skipped job → `areaRan()` devuelve `null` → skip no autorizado).

**⚠️ CRÍTICO (C2):** Requiere fetch de la rama base antes del guard: `git fetch --depth=1 origin ${{ github.base_ref }}` (o `fetch-depth: 0` en checkout, precedente `api-contract` ci.yml:2970). Sin esto, `origin/main` no existe → guard siempre `exists=false` → gate inoperante en silencio.

### D5: Permisos mínimos (`pull-requests: write`)

**Decisión:** `permissions: contents: read, pull-requests: write` para permitir comentario en PR. `persist-credentials: false` (convención zizmor).

**Rationale:** El comentario en PR es valioso para revisores. Sin `pull-requests: write`, el link cae al job summary (funciona igual pero menos visible).

### D6: Pin SHA de oasdiff-action

**Decisión:** Pin por SHA completo (40 chars) con comentario de versión, siguiendo la convención del repo (zizmor `unpinned-uses`). **Ruta correcta: `oasdiff/oasdiff-action/breaking@<sha>`** (la raíz del repo no tiene `action.yml`; las actions son sub-rutas: `/breaking`, `/changelog`, `/diff`, `/validate`).

**Rationale:** Seguridad de supply chain. El repo ya pina todas las actions por SHA. La ruta `/breaking` es la sub-action correcta (verificado: `oasdiff/oasdiff-action` raíz → 404, `/breaking/action.yml` → 200).

### D7: Evidencia como artifact

**Decisión:** `output-to-file: oasdiff-report.txt` + `actions/upload-artifact` con `if: always() && hashFiles('oasdiff-report.txt') != ''` para evidencia atestable (patrón del repo, p.ej. ci.yml línea 3021).

**Rationale:** Compliance (NIST SSDF PS.3.1 — archivar cada release con su procedencia). `if: always()` garantiza subida incluso si el step de oasdiff falla; `hashFiles` evita error si el archivo no se generó.

**Verificado en el entrypoint del pin (`breaking/entrypoint.sh`, `write_output`):** el
archivo se escribe **solo cuando hay breaking changes** — la action tolera el exit 1
de la primera pasada, renderiza el reporte y recién después sale en 1. En un pass
limpio no hay archivo, no hay artifact y el veredicto verde lo sostiene el propio
step. El escenario del spec (“… y `oasdiff-report.txt` was generated”) se cumple tal
cual: la evidencia existe en el caso que necesita auditoría, el bloqueo.

**Open question cerrada:** Upload siempre (no solo en failure), porque el spec exige evidencia en pass Y fail.

### D8: Complementariedad con Spectral

**Decisión:** oasdiff NO reemplaza Spectral. Spectral valida calidad estática del spec nuevo; oasdiff valida compatibilidad del delta. Ambos en el mismo stage, ambos cableados al agregador.

**Rationale:** Son orthogonal. Spectral detecta naming/security/schema issues; oasdiff detecta breaking changes. No solapan.

## Risks / Trade-offs

- [Riesgo] Spec base no existe en origin/main (primera vez) → exit 102 → job falla. → Mitigación: guard con `git cat-file -e` que salta el job si no existe.
- [Riesgo] Spec no parseable → exit 102 → job falla. → Mitigación: el spec ya pasa Spectral en `api-contract`, así que debería parsearse.
- [Riesgo] `pull-requests: write` no otorgado → comentario no se publica. → Mitigación: el link cae al job summary (funciona igual).
- [Riesgo] Pin SHA de oasdiff-action → si la action se actualiza, hay que actualizar el SHA. → Mitigación: Dependabot/Renovate para SHA bumps.
- [Riesgo] oasdiff es Go binary → requiere Docker o binary en runner. → Mitigación: la action oficial maneja la instalación automáticamente.

## Migration Plan

1. Crear `.oasdiff.yaml` en la raíz.
2. Añadir job `api-breaking-changes` en ci.yml (junto a `api-contract`).
3. Añadir `- api-breaking-changes` a `needs` de `prebuild-quality-complete`.
4. Actualizar docs (líneas 2878, 2939, matriz §23.3.2, §8182-8272, CONTEXT-CICD.md).
5. Verificar con PR deliberado con breaking change.

## Open Questions

- ¿Se debe subir la evidencia siempre o solo en failure? (Recomendación: siempre, para compliance.) → **cerrada**: siempre (`if: always() && hashFiles(...) != ''`).
- ¿Se debe añadir una segunda invocación con `MISSING-VERSION-BUMP`? (Recomendación: fase 2, cuando la deuda de versionado baje.) → **fase 2**, fuera de este change.

## Deviations (verificadas al implementar, 2026-12-02)

Fuentes: `breaking/action.yml` del pin `533dbf3adf9462a3f4fe58bd61231c977d837342` (v0.2.3),
`README.md` de `oasdiff/oasdiff-action` y `docs/CONFIG-FILES.md` de oasdiff.

### D9: `fail-on` en `.oasdiff.yaml` **y** en el input de la action

**Decisión:** `.oasdiff.yaml` (`fail-on: ERR`) es la política versionada que usa un
dev en local; el job repite `fail-on: ERR` en `with:` porque el input gana sobre el
archivo (precedencia documentada por la action). Sin la repetición, un PR podría
rebajar el gate editando `.oasdiff.yaml` en el mismo diff que introduce el breaking
change. Los dos valores se cambian juntos (comentado en ambos archivos).

**Alternativa descartada:** solo en el archivo (más limpio, pero fail-open ante
tampering del propio PR).

### D10: el guard cubre dos casos, no uno

**Decisión:**

1. `origin/<base_ref>` ausente en el clon → `exit 1`. Es un error de configuración:
   sin base no hay comparación y un verde sería falso.
2. `apps/server/openapi.yaml` ausente en la base → `exists=false` + `::notice::`, y
   el step de oasdiff se salta (primera publicación del contrato: escenario "Spec
   base not found" del spec).

**Rationale:** el escenario del spec solo cubre el caso 2. Colapsar ambos en
`exists=false` convertía el caso 1 en un bypass silencioso del gate.

### D11: `fetch-depth: 0` en el checkout, sin `git fetch` explícito

**Decisión:** el checkout trae historia completa (precedente `api-contract`). No se
añade `git fetch --depth=1 origin ${{ github.base_ref }}` porque el repo prohíbe
interpolar contextos `github.*` en `run:` (PRD regla #5); hacerlo vía `env:` es
posible pero redundante con un clon completo, y `--depth=1` deja el grafo shallow.

### D12: `review` queda en su default (`true`)

La action sube los dos specs **cifrados client-side** a oasdiff.com para generar el
enlace del review side-by-side que pide el spec (la clave vive en el fragmento de la
URL, el servidor no los lee). Si se decidiera que ningún spec salga del CI:
`review: 'false'` — el gate, las anotaciones y el artefacto no cambian; solo
desaparece el enlace.

### D13: `.oasdiff.yaml` documenta las excepciones, no las inventa

`err-ignore` es un archivo de patrones regex (uno por línea) sin soporte de fechas de
expiración; `severity-levels` permite bajar un check a `none`. No se crea
`oasdiff-err-ignore.txt` vacío: un archivo sin patrones no aporta y el formato solo
tiene sentido con excepciones reales. La caducidad la sostiene el PR que añade el
patrón y la revisión del gate.

## Correcciones de premisas

- `output-to-file` **sí** es input de `breaking` en v0.2.3, igual que `config`,
  `review` y `allow-external-refs`.
- `.oasdiff.yaml` en la raíz **sí** lo lee la action (desde `$GITHUB_WORKSPACE`) y
  sus claves son flags del CLI (`fail-on`, `err-ignore`, `severity-levels`, …).
- `err-ignore` **no** soporta fechas de expiración (lo asumía la task 1.2).
- `fail-on` acepta `ERR`, `WARN` y `MISSING-VERSION-BUMP`; el gate usa `ERR`.
- El ejemplo de §49.9 usaba `npx @oasdiff/cli diff --fail-on` (esa CLI no existe) y
  links a `Tufin/oasdiff` (repo renombrado a `oasdiff/oasdiff`). Reemplazados.
- `allow-external-refs` se deja en `false` (default, anti-SSRF): el spec generado no
  tiene `$ref` externos.
