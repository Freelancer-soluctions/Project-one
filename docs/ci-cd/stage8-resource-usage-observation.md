# Stage 8 — Resource Usage Observation (sin gate)

Cubre el change `ci-stage8-resource-usage-observation`. **Observación pura,
advisory por diseño**: sin gate, sin threshold, fuera de los agregadores.

## 1. Job

`performance-resource-usage-observation` en `.github/workflows/deploy.yml`:

- `needs: [stage7-complete, deploy-staging]`,
  `if: needs.stage7-complete.result == 'success'`, sin matriz, timeout 20,
  concurrency group `deploy-staging`.
- Se conecta al clúster EKS de staging (`vars.STAGING_EKS_CLUSTER`) con OIDC.
- **Muestreo CPU/memoria por pod** con metrics-server:
  `kubectl top pods -n $NAMESPACE --no-headers` cada
  `vars.RESOURCE_USAGE_POLL_SECONDS` (default 15 s) durante
  `vars.RESOURCE_USAGE_SECONDS` (default 300 s). Cada muestra se guarda en
  `e2e/performance-reports/resource-samples/top-<n>.txt`. Si una muestra falla,
  se registra un aviso y se continúa (no bloquea).
- **I/O, pools y FDs solo si staging tiene Prometheus** (`secrets.PROM_URL`):
  consulta `vars.PROM_IO_QUERY`, `vars.PROM_POOLS_QUERY`, `vars.PROM_FDS_QUERY`
  y escribe `prometheus-resources.json`. Sin `PROM_URL` el job no consulta y
  el script registra `"no disponible"` en cada uno.
- `scripts/ci/resource-usage.mjs` agrega las muestras y escribe
  `e2e/performance-reports/resource-usage.json`. Siempre sale 0 (sin gate).
- Artefacto `evidence-performance-resource-usage-<run_id>` (`if: always()`,
  retención 30 días): `resource-usage.json`, muestras crudas y, si aplica,
  `prometheus-resources.json`.

## 2. Salida `resource-usage.json`

```json
{
  "version": 1,
  "kind": "stage8-resource-usage",
  "observationOnly": true,
  "gate": "none",
  "thresholds": null,
  "samples": 20,
  "pods": {
    "api-7d9c8f6b5-abcde": {
      "cpuMillicores": { "min": 12, "max": 20, "avg": 16, "samples": 20 },
      "memoryMiB": { "min": 128, "max": 160, "avg": 144, "samples": 20 }
    }
  },
  "extra": {
    "prometheus": "no disponible",
    "io": "no disponible",
    "pools": "no disponible",
    "fds": "no disponible"
  }
}
```

Con Prometheus disponible: `"prometheus": "available"` y los valores numéricos
de `io`, `pools`, `fds` (una consulta sin resultado o ausente queda
`"no disponible"`).

## 3. Promoción

Este job es advisory por diseño. Solo se promueve si el equipo acuerda un
threshold (por ejemplo, memoria working set o CPU sostenida); hasta entonces
no se añade a `stage8-performance-complete` ni bloquea.

## 4. Variables

| Nombre                                                  | Uso                                                |
| ------------------------------------------------------- | -------------------------------------------------- |
| `STAGING_EKS_CLUSTER`                                   | clúster EKS de staging (obligatorio)               |
| `EKS_NAMESPACE`                                         | namespace (default `default`)                      |
| `RESOURCE_USAGE_SECONDS`                                | duración del muestreo (default 300)                |
| `RESOURCE_USAGE_POLL_SECONDS`                           | intervalo de muestreo (default 15)                 |
| `PROM_URL`                                              | secreto; si falta, I/O/pools/FDs = `no disponible` |
| `PROM_IO_QUERY` / `PROM_POOLS_QUERY` / `PROM_FDS_QUERY` | consultas Prometheus opcionales                    |

## 5. Pruebas

`scripts/ci/resource-usage.test.mjs`: parseo de CPU/memoria y `kubectl top`,
agregados min/max/avg, `"no disponible"` sin Prometheus, valores con
Prometheus, CLI (siempre exit 0) y wiring del job (sin gate, fuera del
agregador).

## 6. Pendiente externo

La corrida real contra staging (metrics-server/EKS y Prometheus) no se ejecuta
en este entorno (task 2.1); la verificación es unitaria y estática.
