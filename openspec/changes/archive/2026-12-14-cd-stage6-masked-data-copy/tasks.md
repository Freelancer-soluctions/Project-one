# Change: cd-stage6-masked-data-copy

## Tasks

### 1. Decision record

- [x] 1.1 Record synthetic vs masked decision (criteria: PII risk, refresh need, hosting cost, RDS extension availability). → **sintético**: `docs/ci-cd/stage-6-masked-data.md` (tabla de criterios).
- [x] 1.2 If synthetic accepted: declare synthetic as single source, archive C11 as no-op, close the gap "quién refresca" (document in `docs/ci-cd/stage-6-deploy-staging-adjusted.md`). → fase 2 archivada; "quién refresca" = el seed se regenera en cada corrida (sin copia).
- [ ] 1.3 If masked accepted: proceed to phase 2 tasks below. → **N/A**: se eligió sintético.
- [x] 1.4 Document decision rationale in proposal.md. → rationale enlazado a `stage-6-masked-data.md` (single source of truth).

### 2. Verify RDS extension availability (conditional)

- [ ] 2.1 Verify `postgresql_anonymizer` availability in RDS allowed extensions list. → **N/A**: no se necesita con datos sintéticos; queda como paso de reapertura documentado.
- [ ] 2.2 If not available: design external masking pipeline (dump → ephemeral container with `anon` → restore in staging/volume DB). → **N/A** (fase 2 archivada).
- [x] 2.3 Document the masking location decision. → "no aplica; no hay copia de producción" en `stage-6-masked-data.md`.

### 3. PII review/audit (Phase 0 gate — BEFORE implementation)

- [ ] 3.1 PII column inventory + data dictionary: identify which columns/tables contain PII. → **BLOQUEADO (externo)**: la revisión PIA la firma seguridad; el gate de PII automático ya cubre detección de formas (email/teléfono/RFC/CURP).
- [ ] 3.2 Map masking rules to business rules (RN-xxx) for traceability. → **N/A** con datos sintéticos (no se enmascara nada).
- [ ] 3.3 Security review (OWASP/PIA) sign-off before any implementation proceeds. → **BLOQUEADO (externo)**: requiere revisor humano.
- [x] 3.4 If PII review fails: stop; do not implement masking pipeline. → decisión ya es no pipeline (sintético): no hay PII que exponer.

### 4. PostgreSQL Anonymizer pipeline (conditional, only if masked accepted AND PII review passed)

- [ ] 4.1–4.9 Pipeline `anon`, Replica Masking, S3 SSE-KMS, cadencia, advisory lock, rollback. → **N/A**: sintético elegido; pasos de reapertura en `stage-6-masked-data.md`.

### 5. Fail-closed enforcement

- [x] 5.1 Create `scripts/ci/masked-data-verify.mjs` (testable module) that samples the masked copy for unmasked PII and exits non-zero on detection. → escanea muestra de CI (seed/DB volumen) por forma de PII. `normalizeRows` trata la muestra vacía (`psql` vacío o `json_agg` = `null`) como cero filas, no como error.
- [x] 5.2 Create `scripts/ci/masked-data-verify.test.mjs` with unit tests (mock DB, verify detection, verify fail-closed). → 9 tests.
- [x] 5.3 Ensure script outputs structured JSON report + exit code (0 = pass, 1 = fail). → `{ passed, source, checked, findings }`; hallazgos enmascarados (2 caracteres).

### 6. Delta spec

- [x] 6.1 Create `specs/data-masking-pipeline/spec.md` with ADDED requirements: never unmasked prod data, masking rules, refresh cadence, storage, PII review. → 3 requisitos.
- [x] 6.2 Include scenarios: masked copy refreshable, masking verification fails → gate blocks, no real prod data without masking. → escenarios incluidos (sintético como fuente, gate fail-closed, decisión única).

### 7. Aggregator wiring (blocking from day 1, if implemented)

- [ ] 7.1 Wire `masked-data-verify` into `stage6-testing-complete` aggregator (no skips authorized). → **N/A con decisión sintético**: el escaneo corre en `migration-volume.yml` sobre la muestra real; no se añade como required check porque la fase de datos enmascarados no existe.
- [ ] 7.2 (dedupe) Ruleset binding owned by C9 (deployment-smoke) task 4.2; this task only references it. → **BLOQUEADO (acción manual del owner, fuera del repo)** si se reabre.

### 8. Cross-reference C10

- [x] 8.1 Declare C11's decision record as single source of truth for synthetic-vs-masked decision. → `docs/ci-cd/stage-6-masked-data.md`.
- [x] 8.2 Update C10 to consume C11's decision record (cross-reference in both changes). → C10 tasks 5.1/5.4 y `stage-6-db-migrations.md` §9b enlazan la decisión.

### 9. Documentation + verification

- [x] 9.1 Document "quién genera y refresca" in `docs/ci-cd/stage-6-deploy-staging-adjusted.md`. → §9c (tabla de datos sin PII) + `stage-6-masked-data.md`.
- [x] 9.2 Document cadence, storage, PII review in `docs/ci-cd/stage-6-db-migrations.md`. → §9b enlaza la decisión única (no la repite): sin cadencia ni almacenamiento porque no hay copia; la revisión PIA queda como prerrequisito de reapertura en `stage-6-masked-data.md`.
- [x] 9.3 Update TESTING box comment in `docs/ci-cd/ci-cd-pipeline-empresarial.md` to reference C11's decision record. → referencia añadida en la sección de datos de Stage 6.
- [x] 9.4 Run `openspec validate cd-stage6-masked-data-copy --strict` and confirm no errors. → válido.
- [x] 9.5 If archived as no-op: document synthetic as single source in `docs/ci-cd/stage-6-deploy-staging-adjusted.md`. → §9c.
