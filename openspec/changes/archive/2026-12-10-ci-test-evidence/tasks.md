## 0. Convención doc-only + Systemic wiring (Fase 0, antes de Fase 1)

- [x] 0.1 Publicar la convención de naming `evidence-<job>-<run_id>`, retención (≤400 días GH + export externo 7 años) y
      contenido mínimo por tipo de job en `docs/ci-cd/` o `docs/quality/`.
- [x] 0.2 Alinear la convención con `ci-build-scan-evidence` para no crear dos estándares.
- [x] 0.3 Condicionar el consumo en Stage 9 a su existencia o a un contrato/interface documentado.

## 1. Aplicación en jobs de Stage 4:

- [x] 1.1 Actualizar cada job de test del Stage 4 para subir JUnit + traces/capturas con `if: always()`.
- [x] 1.2 Aplicar la convención de naming y retención a cada artifact.
- [x] 1.3 Definir el contenido mínimo por tipo de job (JUnit/PNGs/JSON).

## 2. Consumo en Stage 9 (condicionado)

- [x] 2.1 Verificar que el Compliance evidence archive (Stage 9) consume los artifacts, o definir un contrato/interface
      documentado si Stage 9 no existe.

## 3. Verificación

- [x] 3.1 Verificar que los artifacts se suben en fallo y éxito.
- [x] 3.2 Verificar retención aplicada correctamente (≤400 días GH).

## 4. Documentación

- [x] 4.1 Documentar la convención y su relación con Stage 9 y `ci-build-scan-evidence`.
- [x] 4.2 Trackeado: pipeline de export externo (7 años, S3 Object Lock / OCI registry) documentado como tarea de infra/Stage 9 en `docs/quality/test-evidence-convention.md`.
