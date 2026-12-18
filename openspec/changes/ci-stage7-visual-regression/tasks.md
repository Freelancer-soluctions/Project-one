# Tasks

## 1. Visual regression test scripts

- [x] 1.1 Create visual regression test scripts in e2e/ with toHaveScreenshot (páginas clave)
- [x] 1.2 Configure precondition: prisma db seed (upsert) + page.clock.setFixedTime + mask regiones dinámicas
- [x] 1.3 Disable animations by default (animations: 'disabled')
- [x] 1.4 Define maxDiffPixels threshold after calibration (default 0.2)

## 2. Stage 7 workflow

- [x] 2.1 Add quality-visual-regression job to deploy.yml Stage 7 (advisory, not blocking in phase 1)
- [x] 2.2 Configure single renderer (Playwright Docker image) for baseline generation and comparison
- [x] 2.3 Add artifact upload for visual diff (if: failure)
- [ ] 2.4 Verify job runs and produces diff report — pendiente (merge-run: sin staging ni contenedor Playwright en este entorno)

## 3. Aggregators

- [x] 3.1 Add quality-visual-regression to stage7-quality-complete aggregator needs (self-addition, hosted by ci-stage7-a11y-audit — same pattern as security: DAST creates, API-sec adds)

## 4. Documentation

- [x] 4.1 Document visual regression policy (conditional, advisory, kill-switch) in docs/ci-cd/
- [x] 4.2 Create RTM in docs/traceability/ci-stage7-visual-regression.md
- [x] 4.3 Define advisory→blocking promotion: owner (frontend lead) + deadline (2027-01-15); promote after maxDiffPixels calibrated, or remove from Stage 7 (keep Stage 4 only)

## 5. Verification

- [x] 5.1 Run openspec validate ci-stage7-visual-regression
- [x] 5.2 Verify staging baseline is separate from Stage 4 baseline
- [x] 5.3 Verify precondition (seed + clock + mask) is enforced
- [x] 5.4 Verify no third-party upload (Chromatic/Percy)
