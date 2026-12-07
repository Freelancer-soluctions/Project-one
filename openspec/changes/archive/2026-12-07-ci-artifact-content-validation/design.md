# Design

## Context

El pipeline construía y publicaba la imagen (`image`) pero nunca validaba su **contenido**: qué archivos entran, qué
archivos prohibidos no entran y qué metadatos lleva. `container-structure-test` (CST) con `--driver tar` lo hace sin
daemon Docker, pero solo soporta tests de _file existence_ y _metadata_ (`commandTests` requiere el driver `docker`).

Verificado el 2026-12-03 contra el repo upstream: CST **no** está archivado ni congelado (v1.21.1, v1.22.0 y v1.22.1
publicadas entre octubre y diciembre de 2025); lo que sigue vigente es la limitación del driver `tar`.

## Goals / Non-Goals

**Goals:**

- Gate bloqueante que valide el contenido y los metadatos de la imagen.
- Agregador `build-quality-complete` con veredicto estricto y testeado.
- Evidencia (reporte) como artifact.

**Non-Goals:**

- No Dockle (solape con Trivy/Hadolint).
- No `commandTests` (no soportados por el driver tar).
- No modificar el Dockerfile.
- No bindear al ruleset (acción externa; el procedimiento queda documentado y el binding está **pendiente**).

## Decisions

### D1: Driver tar, sin daemon

`--driver tar` sobre un tar en formato `docker save`. Los tests de existencia y de metadatos funcionan; `commandTests`
no existen en este modo y no se intentan.

### D2: La config de CST es ESTÁTICA (corrige la premisa del change)

El change original pedía un script `scripts/ci/generate-cst-yaml.mjs` porque "un YAML estático no puede llevar el
commit". Eso solo era cierto por el test de la label `org.opencontainers.image.revision`. Pero esas labels las inyecta
`docker/metadata-action` **en el job `image`**, no el Dockerfile: el job de validación reconstruye la imagen para
exportarla, así que tendría que fijar la label él mismo y luego comprobarla — una tautología. La coherencia de labels
(`revision`/`created`/`source`/`version`) queda para el job `oci-labels-version-coherence`, que inspecciona la imagen
**publicada** por digest.

**Decisión:** config versionada y revisable en PR: `apps/server/cst-config.yaml`. Sin generator, sin `Date.now()`, sin
nada dinámico que pueda derivar.

### D3: El job de validación reconstruye la imagen; el job `image` no se toca

`docker/build-push-action` no puede pushear y exportar un tar en la misma invocación (`outputs` sustituye a
`push`/`load`), y en PRs la imagen no se publica. Se descartó tocar `image` (arriesga la publicación, la atestación y
el digest que consumen los despliegues).

**Decisión:** el job exporta su propio tar con `outputs: type=docker,dest=${{ runner.temp }}/server-image.tar`,
`cache-from: type=gha,scope=server-image`, `provenance: false`, `sbom: false`, y los mismos build-args
(`GITHUB_SHA`, `SOURCE_DATE_EPOCH`) — sin ellos `dist/version.json` no se escribe y el test de existencia fallaría.

### D4: Qué se asserta

- **Presentes**: `dist/version.json`, `dist/bin/index.js`, `package.json` del workspace, `prisma/schema.prisma`,
  `node_modules` raíz.
- **Ausentes**: `/app/.git`, `/app/.env`, `apps/server/.env`, `.env.local`, `.env.production`, `apps/server/tests`,
  `dist/tests`.
- **Metadatos**: `user: 'app'`, `envVars: NODE_ENV=production` (subset) y `unboundEnvVars` para secretos
  (`DATABASE_URL`, `AES_GCM_KEY`, `JWT_SECRET`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`).

Detalles verificados contra el código de CST (`pkg/types/v2/metadata.go`): la clave es `envVars` (no `env`), la
comparación de env es **subset** (solo las claves listadas), y `user`/`labels` son **exact-match** sobre el config de
la imagen. El Dockerfile usa `USER app`, así que el config guarda `app`, **no** `1001`: assertar `1001` habría fallado
siempre.

### D5: Globos fuera de CST

CST solo acepta rutas literales; `.env.*`, `*.test.ts` y `*.spec.ts` no son expresables. Un step aparte lista las capas
del mismo tar (`tar -xOf` + `tar -tf -`, en streaming, sin extraer 600 MB a disco) y falla si aparece una coincidencia.

### D6: Gate bloqueante + agregador propio

`artifact-content-validation` sin `continue-on-error`, `needs: image`. Agregador `build-quality-complete`
(`Build Quality Complete`, `if: always()`, `needs: [image, artifact-content-validation]`) con el modo `build-quality`
de `scripts/ci/stage-aggregator-verdict.mjs`: ningún skip autorizado (si `image` falla, el skip del job de validación
debe teñir el agregador).

### D7: Toolchain

CST **1.22.1** pineado en `mise.toml` (`aqua:GoogleContainerTools/container-structure-test`) con checksums por
plataforma en `mise.lock`; en CI se instala con `mise install --locked` tras `jdx/mise-action` con `install: false`
(evita bajar todo el toolchain de lint/seguridad).

### D8: Binding al ruleset (fuera del repo)

`needs` no cruza workflows: `build-complete` vive en `ci.yml` y este agregador en `build.yml`. Su enforcement es un
required check independiente del ruleset 21227644. Nombre congelado: `Build Quality Complete`. Procedimiento en
`docs/CONTEXT-CICD.md` §29.7. **Binding pendiente** (requiere ≥1 run real y confirmación del owner).

## Verification evidence (2026-12-03, local)

- CST 1.22.1 instalado con `mise install --locked`; `mise lock --check` exit **0**; `container-structure-test version`
  → `1.22.1`.
- **Sin daemon Docker disponible** en la máquina, así que se construyó una imagen sintética en formato `docker save`
  (`manifest.json` + `config.json` + `layer.tar`, `User: app`, `NODE_ENV=production`) para ejercitar CST de verdad:
  - Caso sano: **13/13 PASS**, exit **0**.
  - Caso mutado (sin `dist/version.json`, con `.git`, con `.env` en `/app` y en `apps/server`, `NODE_ENV=development`,
    `User: root`): **8 pass / 5 fail**, exit **1**, con los errores esperados (`File /app/.env should not exist but
does`, `env var NODE_ENV value development does not match`, `Image user root does not match config user: app`).
- Glob sweep: tar sano → 0 coincidencias; tar con `.env`/`.spec.ts` → coincidencias y exit 1.
- `stage-aggregator-verdict.test.mjs`: **42 tests pass** (5 nuevos del modo `build-quality`, incluye skip no autorizado
  en los 3 eventos, `failure`/`cancelled` y `missing`).
- `actionlint build.yml` **0** · `yamllint` (workflow + `apps/server/cst-config.yaml`) **0** · markdownlint **0** ·
  vale **0** · `prettier --check` limpio · diagrama ASCII del doc con las 88 columnas intactas.
- `openspec validate ci-artifact-content-validation --strict` → _valid_.

## Deviations

- **V1 — se elimina el generator de YAML** (tasks 1.1–1.3 originales). La config es estática porque la única parte
  dinámica era una label que el propio job no puede validar honestamente (D2). Sin script no hay nada que testear ni
  que pueda derivar.
- **V2 — el job `image` no exporta el tar** (task 2.1 original): imposible con `push` en la misma acción y en PRs no hay
  push. La exportación vive en el job de validación, con caché `server-image` para no pagar el build completo.
- **V3 — metadatos acotados y corregidos** (task 1.2 original): `user: app` (no `1001`), clave `envVars` (no `env`), sin
  labels; se añade `unboundEnvVars` para secretos.
- **V4 — globs en un step aparte** (task 1.2 original pedía `.env.*`/`*.test.ts`/`*.spec.ts` dentro de CST, que solo
  acepta rutas literales).
- **V5 — premisa "CST en modo mantenimiento" desactualizada**: el repo no está archivado y publicó tres releases entre
  octubre y diciembre de 2025. Se documenta la limitación real (driver tar sin `commandTests`), no la obsolescencia.
- **V6 — el `mise lock` regenerado absorbió una entrada preexistente**: `mise.toml` ya declaraba `vale` en el worktree
  sin que `mise.lock` lo tuviera (drift que rompía `mise lock --check`). El diff de `mise.lock` incluye por tanto 35
  líneas de `vale` además de las 35 de CST.
- **V7 — binding al ruleset NO ejecutado** (task 4.2): es una mutación externa del ruleset 21227644 y exige un run real
  del job; queda documentado y marcado como pendiente, no como hecho.

## Risks / Trade-offs

- [Riesgo] El job paga un segundo build de la imagen en cada PR/push que toca el server. → Mitigación: `cache-from` del
  mismo scope `server-image`; coste real a medir en el primer run.
- [Riesgo] `outputs: type=docker` con `provenance`/`sbom` podría chocar en versiones futuras de buildx. → Se fijan
  explícitamente a `false`.
- [Riesgo] Sin binding, el gate se reporta pero no bloquea. → Conocido y documentado (§29.7); el agregador ya falla
  fail-closed cuando se le consulte.

## Migration Plan

1. Pinear CST en `mise.toml` + `mise.lock` (hecho).
2. `apps/server/cst-config.yaml` (hecho).
3. Jobs `artifact-content-validation` + `build-quality-complete` (hecho).
4. Documentar el procedimiento de binding (hecho). Bindear tras el primer run (pendiente).

## Open Questions

- ¿Merece la pena reutilizar el tar del job `image` vía artifact cuando exista una vía soportada de export+push?
- ¿Se añade Trivy config check para `HEALTHCHECK`/non-root? (Hoy: fuera de scope.)
