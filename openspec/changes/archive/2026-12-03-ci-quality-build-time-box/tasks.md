# Tasks

## 1. Actualizar `docs/ci-cd/ci-cd-pipeline-empresarial.md` — caja QUALITY (build-time)

- [x] 1.1 Editar línea 3374 para enlazar `Metadatos de build: version.json + etiquetas OCI` con el nuevo item de coherencia del Stage 3 QUALITY; verificar que el enlace apunta a la sección correcta del doc
- [x] 1.2 Reescribir la caja `QUALITY (build-time)` (líneas 3399–3416) con los 6 items propuestos: Bundle Size Budget (size-limit, BLOQUEANTE, solo frontend), Bundle Analysis (INFORMATIVO, solo frontend), Source maps (INFORMATIVO/higiene, ZAP Low), Artifact Content Validation (container-structure-test, archivos esperados/ausentes + metadatos, driver tar), Etiquetas OCI + version.json coherentes con el commit (aserción de diseño propio), Image layer efficiency (dive CI, `.dive-ci`); verificar alineación ASCII (~86 chars/línea)
- [x] 1.3 Añadir sección de límites/pruebas pendientes inmediatamente después de la caja: CST exit codes sin documentar (probar empíricamente), CST en modo mantenimiento, command tests no soportan driver tar, YAML de tests debe generarse en pipeline con `${{ github.sha }}`; dive exit 1 confirmado en fuente pero README no lo documenta; dive es "beta quality"; ZAP Low → source maps es higiene; NIST SSDF no exige inspeccionar la salida del build (PS.2.1/PS.3.1 solo integridad/archivo)
- [x] 1.4 Documentar la decisión "Dockle NO se añade" con rationale: solape con Trivy §3 (no-root DS002, secretos por defecto) + Hadolint (DL3002, DL3007, DL3020, DL3012); matiz Trivy non-root requiere `--image-config-scanners misconfig` o `--compliance docker-cis-1.6.0` (deshabilitado por defecto); matiz Hadolint DL3057 (HEALTHCHECK missing) con severidad default Ignore; hueco residual (HEALTHCHECK, `.git`/`.cache`) cubierto por CST + opción `--compliance docker-cis-1.6.0`

## 2. Actualizar diagrama 23.3 del doc

- [x] 2.1 Sustituir las 3 líneas actuales del diagrama (3399–3416) por las 6 del nuevo bloque QUALITY, manteniendo cabecera `QUALITY (build-time)` y sangría `├─`/`└─`
- [x] 2.2 Marcar bloqueantes vs informativos en cada item del bloque (siguiendo el patrón de la caja SECURITY del mismo stage con sub-líneas `│`)
- [x] 2.3 Añadir al pie de la caja las dos líneas: "Movido al Stage 2: Spectral, oasdiff, verificación tsconfig/Dockerfile" y "No añadido por solape: Dockle (ya lo cubren Trivy y Hadolint)"
- [x] 2.4 Verificar ancho ASCII de cada línea del bloque (~86 chars/línea) para no romper la alineación del borde `│ … │`
- [x] 2.5 Decidir y documentar si el nuevo gate (Artifact Content Validation) es bloqueante del stage o job independiente (precedente: `build-security-complete` línea 2920); documentar la decisión en el doc

## 3. Reconciliar matriz §23.3.2 del doc

- [x] 3.1 Revisar las filas QUALITY de la matriz §23.3.2 (§23.4 (~4061–4066) y §23.5 (~4128–4132)) para identificar contradicciones con el nuevo contenido de la caja
- [x] 3.2 Actualizar las filas QUALITY pre-build/post-build para reflejar los 6 items de la caja (Bundle Size Budget, Bundle Analysis, Source maps, Artifact Content Validation, Etiquetas OCI + version.json, Image layer efficiency)
- [x] 3.3 Verificar que las filas QUALITY de la matriz no contradigan la caja ni el diagrama 23.3

## 4. Verificar docs existentes relacionadas

- [x] 4.1 Ejecutar `openspec list` para detectar changes activos que toquen QUALITY build-time; documentar hallazgos en el change
- [x] 4.2 Verificar `docs/learning/quality-gates.md` (si existe) para detectar referencias a la caja QUALITY antigua; documentar hallazgos
- [x] 4.3 Confirmar que `docs/CONTEXT-CICD.md` no requiere cambios ahora (grep confirmó ausencia de referencias a QUALITY build-time/Dockle/CST/dive); documentar el no-cambio en el change

## 5. Verificación final

- [x] 5.1 Releer las secciones editadas del doc para verificar coherencia interna (caja, diagrama, matriz, línea 3374)
- [x] 5.2 Ejecutar `openspec validate ci-quality-build-time-box` y verificar que pasa sin errores
- [x] 5.3 Actualizar RTM en `docs/traceability/ci-quality-build-time-box.md` si aplica (este change es de documentación; RTM puede ser N/A)
