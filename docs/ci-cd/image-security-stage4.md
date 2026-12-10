# Seguridad de imagen — Stage 4 (secret scan + CIS)

> Change: `ci-stage4-image-security`. Cablea dos GAPs de la caja SECURITY del Stage 4:
> `image-secret-scan` y `container-hardening`. Ambos consumen la imagen del Stage 3
> (`transfer-package` → `docker load`, sin rebuild) y son **blocking desde día 1**.

## 1. Por qué

- `build.yml` escanea vulnerabilidades con `--scanners vuln`; **no** ejecuta el secret scanner sobre la
  imagen final. Stage 3 solo cubre capas propias y Trivy omite la base, así que un secreto horneado en
  cualquier capa podía pasar.
- Hadolint valida el Dockerfile estático, pero no el hardening efectivo del contenedor (usuario,
  HEALTHCHECK, buenas prácticas CIS). Trivy `--compliance docker-cis-1.6.0` cierra ese hueco.
- Dockle **no** se añade: solape con Trivy + Hadolint (decisión archivada en el design).

## 2. Jobs

| Job                   | Comando                                                                            | Qué detecta                                           |
| --------------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------- |
| `image-secret-scan`   | `trivy image --scanners secret --format sarif --exit-code 1`                       | Secretos en la imagen completa (incl. base)           |
| `container-hardening` | `trivy image --compliance docker-cis-1.6.0 --severity HIGH,CRITICAL --exit-code 1` | Controles CIS Docker 1.6.0 fallidos de severidad alta |

Común:

- `needs: [repo-discovery, build]`; path-scope `server == true || shared == true`.
- Descarga `transfer-package` del **mismo run**, `docker load` y `docker tag project-one-server:$SHA`
  (mismo patrón que `image-boot-smoke`). Sin rebuild ni “digest publicado”.
- Trivy CLI pinneado `v0.70.0` (misma versión que `build.yml` / `trivy-action`).
- Sin `continue-on-error`; sin service containers.
- `container-hardening` descarga la BD de Trivy con 3 reintentos y falla cerrado si no puede.
- Protected path: no se cuarentenan (security gates, §23.3).

## 3. Evidencia

Convención `ci-test-evidence` (`evidence-<job>-<run_id>`, `if: always()`, retención 30 días ≤ 400):

| Artifact                                | Contenido                      |
| --------------------------------------- | ------------------------------ |
| `evidence-image-secret-scan-<run_id>`   | `image-secret-scan.sarif`      |
| `evidence-container-hardening-<run_id>` | `container-hardening-cis.json` |

El SARIF/JSON se escribe también cuando el gate falla, para poder triar el hallazgo.

## 4. Umbral CIS

- Se aplica `--severity HIGH,CRITICAL` + `--exit-code 1`: cualquier control fallido de esas severidades
  bloquea. Los LOW/MEDIUM no bloquean este gate.
- Baseline medido con Trivy 0.70 sobre una imagen de referencia: el reporte CIS expone 12 controles con
  `Severity` y `TotalFail`, y el filtro de severidad se aplica de verdad (p. ej. `--severity CRITICAL`
  deja solo el control 4.4). En esa referencia fallaban 4.1 (HIGH, usuario), 4.4 (CRITICAL, parches) y
  4.6 (LOW, HEALTHCHECK); el Dockerfile de `apps/server` ya usa `USER app` y `HEALTHCHECK`, así que
  4.1/4.6 no aplican a la imagen real. El primer run de CI registra el baseline exacto de la imagen
  promovida.
- Si aparece un HIGH/CRITICAL legítimo no remediable, la salida es corregir la imagen o registrar una
  excepción auditada; no se baja el umbral sin cambio explícito.

## 5. Verificación local

Secret scan (detección real con un secreto sembrado):

```bash
# Fixture desechable: alpine + un GitHub PAT en /app/leak.txt
printf 'token = "ghp_9fK2mQ7xR4tY8vB3nC6zL1pW5sD0aH2jE4gF"\n' > .tmp/fixture/leak.txt # gitleaks:allow
printf 'FROM alpine:latest\nCOPY leak.txt /app/leak.txt\n' > .tmp/fixture/Dockerfile
docker build -t image-secret-fixture .tmp/fixture

trivy image --scanners secret --exit-code 1 image-secret-fixture
# → exit 1 y hallazgo `github-pat: GitHub Personal Access Token` (verificado con v0.70.0)
```

CIS:

```bash
# La BD de vulnerabilidades debe existir (primera corrida)
trivy image --download-db-only
trivy image --compliance docker-cis-1.6.0 --severity HIGH,CRITICAL --exit-code 1 --format json \
  --skip-db-update --output cis.json <imagen>
# → exit 1 si algún control HIGH/CRITICAL falla; `SummaryControls` contiene ID/Severity/TotalFail.
```

## 6. Wiring

- Ambos jobs están en `needs` de `postbuild-security-complete` (change `postbuild-security-aggregator`),
  junto con `security-functional`, `schemathesis-blackbox` y `zap-baseline`.
- `SCOPED_SECURITY_JOBS` (`scripts/ci/stage-aggregator-verdict.mjs`, modo `postbuild-security`) los autoriza
  como `server`; cubierto por `npm run test:scripts`.
- `postbuild-security-complete` entra en `needs` de `ci-complete`, así que un rojo de seguridad bloquea el merge.
- No duplican `trivy` de `build.yml` (aquel escanea vulnerabilidades y solo corre en push/merge, no en PR)
  ni Hadolint (estático). Este change añade la capa de imagen completa y CIS.
