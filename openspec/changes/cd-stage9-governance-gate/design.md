# Design - cd-stage9-governance-gate

## Decisiones

### D1. Orden fail-closed A → B → C

Un FAIL en A (automático) no llega a B (humano). B solo si A pasó. C (sellado) solo si B pasó.

### D2. Integridad y enlace compartidos

SHA-256 de cada archivo vs manifiesto de Stage 7 y run records de Stage 8; commit + digest == candidato de Stage 10.
Se verifica UNA sola vez, compartida por todo Stage 9 (no se repite en cada sub-caja).

### D3. Quality por registro, no API viva

Leer el registro de Stage 4 (`analysisId` + `alert_status` + commit). Si Stage 4 aún estaba en modo informativo →
se registra como tal, no como PASS. SonarQube PR analyses se borran tras 30 d sin análisis; no consultar la API en vivo.

### D4. Security por readiness.json de Stage 7

Sección de seguridad del `readiness.json` de Stage 7: sin High/Critical nuevos sin waiver (DAST); Prowler advisory →
solo informado.

### D5. Policy-as-code (Conftest; Kyverno solo si hay K8s)

- plan de producción (plan -out → show -json), generado en solo lectura aquí.
- task definition renderizada (imagen solo por digest).
- WAF del ALB: leer la asociación vía `configuration.expressions.references` (el ARN es desconocido antes del apply)
  - prueba negativa obligatoria. Checkov (Stage 6) = reglas genéricas; Conftest = reglas propias. Roles disjuntos.
- Contrato con Stage 10: aplica ESE plan; si queda obsoleto, replanifica y re-evalúa.

### D6. Rollback gate (unifica "Rollback Plan" + "Rollback Gate")

- digest de producción vigente leído del Deployment event record (Stage 10).
- digest anterior retenido (no purgable por Stage 11) + attestation verificada.
- migraciones clasificadas expand-only; destructiva → exige waiver.
- la fase contract es una release aparte (Stage 10).

### D7. Code freeze check

Ventana vigente; excepción explícita y acotada; se REPITE en Stage 10.

### D8. Waivers y SoD

Ninguno vencido; excepciones de separación de funciones registradas.

### D9. Aprobación humana (solo si A pasó)

- Clasificación de riesgo automática (rutas/labels: auth, pagos, IAM/IaC, migraciones destructivas, ingress público)
  → estándar | alto [diseño propio].
- Environment approval: prevent self-review; ramas/tags autorizados; digest + commit fijados en el run ANTES del job
  de aprobación; caducidad ≤7 d [diseño propio; tope nativo 30 d].
  - repo privado+Free: workflow_dispatch con aprobador de lista autorizada ≠ autor ≠ quien dispara (control implementado
    por nosotros; original como comentario #).
- Security Review Board — SOLO si riesgo alto.
- Change Request (Issue con plantilla): ID de cambio, riesgo, enlace al rollback, excepción de freeze si aplica.
  Stage 9 AUTORIZA (ID); Stage 10 REGISTRA el despliegue contra él.

### D10. Sellado

- Release evidence bundle: índice (commit, digest, referencias, hashes, waivers, aprobaciones, excepciones SoD) →
  adjunto a la release en BORRADOR (`draftRelease=true` de semantic-release); Stage 10 la publica como inmutable.
  Cierra el hueco de "copia duradera" de Stage 11.
- Rechazo: el bundle y el motivo se conservan; el rechazo bloquea.

### D11. Ruta de emergencia

Mismo gate, checklist reducido + post-revisión (igual que UAT).

### D12. Dependencia Stage 5

semantic-release con `draftRelease=true` y releases inmutables activadas; si Stage 5 publica la release directamente,
el bundle ya no podrá adjuntarse.

## Archivos afectados

- `.github/workflows/deploy.yml` (nuevo job en Stage 9 GOVERNANCE).
- `docs/ci-cd/ci-cd-pipeline-empresarial.md` §23.3 (caja GOVERNANCE de Stage 9), §71.
- `.github/CODEOWNERS` (change request template).
