# Convenciones de wiring del Stage 4 (POST-BUILD INTEGRATE)

> Convención centralizada para cablear jobs nuevos de Stage 4: agregador, consumo de artefacto, evidencia, flaky
> protected paths y modo de activación. Definida por el change `ci-stage4-wiring-conventions` y referenciada por los
> changes de Stage 4 (`ci-a11y-gate`, `ci-contract-pact`, `ci-e2e-ephemeral-critical`, `ci-schemathesis-blackbox`,
> `ci-security-functional`, `ci-stage4-image-security`, `ci-zap-baseline`, `ci-visual-regression` y
> `ci-stage4-sonar-quality-gate`). Evita reimplementar las mismas enmiendas en cada change y el drift entre ellos.
>
> Este documento es la convención de **uso**: no modifica `ci.yml`, el agregador ni `scripts/ci/`. Cada change
> implementa el wiring de sus propios jobs siguiendo estas reglas.

## 1. Wiring al agregador de Stage 4

Cada job nuevo de Stage 4 SHALL entrar en el agregador de su caja:

| Caja de Stage 4 | Agregador                     | Modo del verificador |
| --------------- | ----------------------------- | -------------------- |
| TESTING         | `postbuild-tests-complete`    | `postbuild-tests`    |
| SECURITY        | `postbuild-security-complete` | `postbuild-security` |
| QUALITY         | `postbuild-analysis-complete` | `postbuild-analysis` |

Todo job nuevo SHALL además:

1. Entrar en `needs` del agregador correspondiente (`.github/workflows/ci.yml`).
2. Autorizar su path-scope en `scripts/ci/stage-aggregator-verdict.mjs` (modo de su caja) cuando el job pueda
   quedar `skipped` por path-scoping (`repo-discovery.outputs.*`).
3. Cubrirlo con tests en `npm run test:scripts` (`config/vitest/vitest.scripts.config.js`).

Notas de contrato:

- Los agregadores son **estrictos**: `failure`, `cancelled` y `skipped` sin autorización fallan el stage.
- `repo-discovery` va como dependencia directa de cada agregador (el contexto `needs` solo expone
  dependencias directas) — no cambiar esa forma.
- Path-scope hoy: `SCOPED_TESTING_JOBS`, `SCOPED_SECURITY_JOBS` y `SCOPED_ANALYSIS_JOBS` son
  `Map<job, area>` con scope `client|server` (`server` se autoriza si no cambió `server` ni `shared`; `client`
  si no cambió `client` ni `shared`). En `postbuild-analysis` además se autoriza el skip de Sonar cuando
  `SONAR_ENABLED != 'true'` o el PR viene de un fork. La autorización de skip se prueba por
  `evaluateStageAggregator`, no con `jq` inline.
- **SEGURIDAD post-build**: `security-functional`, `schemathesis-blackbox`, `zap-baseline`,
  `image-secret-scan` y `container-hardening` van a `postbuild-security-complete`, NO a
  `postbuild-tests-complete`.
- Los jobs **nocturnos** (p. ej. fuzz de parsers/Jazzer) NO entran en `needs` de ningún agregador de stage.

## 2. Consumo del artefacto

### 2.1 Imagen del Stage 3 — `transfer-package`

Los jobs que necesitan la imagen construida en Stage 3 SHALL usar el artifact `transfer-package`
(`server-image.tar` → `docker load`), con el mismo patrón que `image-boot-smoke` (`ci.yml`, job
`image-boot-smoke`): descarga del artifact, `docker load -i …/server-image.tar` sin rebuild, `docker tag` con el SHA
y `docker run` con los mismos env de test.

- **Sin rebuild**: reconstruir la imagen rompe la trazabilidad del digest escaneado.
- **Sin "digest publicado"**: publicar/firmar el digest es responsabilidad de Stage 5, no de Stage 4.
- **Runs y presupuesto**: `build.yml` se llama como workflow reusable dentro de `ci.yml` (job `build`), por lo que
  `transfer-package` queda en el **mismo run** y la descarga es directa (`actions/download-artifact`), sin polling
  cross-workflow. Si en el futuro se reintroduce una descarga cross-workflow, el presupuesto de espera se testea en
  `scripts/ci/workflow-polling-budget.test.mjs` (y el timeout del job se deriva de ese presupuesto).
- El health loop tolera conexión rechazada bajo `bash -e` (`curl … || true`) y acepta 200 y 503 (misma política que
  `validate` de `build.yml`).

### 2.2 Build del frontend — `client-dist`

Los jobs frontend (visual regression, a11y) SHALL consumir el artifact `client-dist` con
`actions/download-artifact` y servirlo tal cual (sin rebuild), en paralelo al patrón de `transfer-package`.

### 2.3 Jobs source-level — declaración de no-consumo

Los jobs **source-level** (p. ej. `ci-security-functional`) SHALL declarar explícitamente en su spec/proposal que
**NO** consumen `transfer-package` ni `client-dist`: corren contra el código/monorepo, no contra el artefacto.

## 3. Convención de evidencia

Todos los jobs SHALL adoptar la convención `evidence-<job>-<run_id>` (naming, retención ≤400 días en GitHub
Actions + export externo 7 años, contenido mínimo por tipo de job, `if: always()`), definida en
[`docs/quality/test-evidence-convention.md`](../quality/test-evidence-convention.md) por el change
`ci-test-evidence`. Esta convención no la redefine: la referencia.

## 4. Flaky protected paths

Los **security gates** y los **contract tests** NO se cuarentenan (§23.3: protected paths = auth, pagos, migraciones
DB, contract tests, security gates). Los demás tests siguen la política de cuarentena de `ci-flaky-quarantine`
(caducidad ≤3 meses, DRI + issue, salida fix/remove/bajar de nivel, umbral de pass-rate). Ver
[`docs/quality/test-evidence-convention.md`](../quality/test-evidence-convention.md) §7.

## 5. Modo de activación

Todo gate de Stage 4 SHALL declarar explícitamente su modo:

| Modo                                | Cuándo                                                     | Requisitos                                                            |
| ----------------------------------- | ---------------------------------------------------------- | --------------------------------------------------------------------- |
| **Blocking desde día 1** (default)  | Sin violaciones preexistentes conocidas y sin FP no medido | Sin `continue-on-error`, sin advisory                                 |
| **Ratchet** (baseline + expiración) | Violaciones preexistentes desconocidas o FP no medido      | Baseline commiteado, expiración y criterio de graduación documentados |

- Prohibido `continue-on-error: true` y el advisory ciego (≥1 run sin criterio de graduación).
- Criterio de graduación explícito (ej. "0 violaciones críticas en ≥5 runs") para pasar de ratchet a blocking.
- Gates que necesitan ramp-up real (a11y) arrancan en ratchet con baseline revisado en el PR.
- Visual regression es blocking desde día 1 (baseline commiteada y revisada en el PR; falla ante cualquier diff vs baseline).

## 6. Checklist para un job nuevo de Stage 4

- [ ] Está en `needs` del agregador de su caja (`postbuild-tests-complete`, `postbuild-security-complete` o
      `postbuild-analysis-complete`) o es nocturno y queda fuera a propósito.
- [ ] Su path-scope está autorizado en `stage-aggregator-verdict.mjs` (modo de su caja) y `npm run test:scripts` pasa.
- [ ] Consume `transfer-package` (imagen) o `client-dist` (frontend), o declara que es source-level.
- [ ] Sube evidencia `evidence-<job>-<run_id>` con `if: always()` y retención ≤400 días.
- [ ] Declara su modo de activación (blocking desde día 1 o ratchet con baseline + graduación).
- [ ] Si es security gate o contract test, queda fuera de cuarentena (protected path).

## 7. Relación con otros changes

- **`ci-test-evidence`**: dueño de la convención de evidencia; este doc solo la referencia (§3).
- **`ci-flaky-policy-update`**: dueño de la política de cuarentena y protected paths; este doc solo la referencia (§4).
- **`ci-build-transfer-package`**: dueño del artifact `transfer-package`; este doc solo documenta su consumo (§2.1).
- Los 7 changes de Stage 4 referencian esta convención en lugar de duplicar las enmiendas en cada proposal/tasks.
- La spec del change (`openspec/changes/ci-stage4-wiring-conventions/specs/ci-stage4-wiring-conventions/spec.md`)
  es la fuente normativa; este doc es su guía operativa.
