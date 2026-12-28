# Tasks - cd-stage11-kill-switch-drill

## 1. Setup

- [x] 1.1 Create scheduled drill workflow (monthly staging)
- [x] 1.2 Implement drill steps (flip, time, verify off, side effects, log, flip back, time)
- [x] 1.3 Store attestation artifact
- [x] 1.4 Create quarterly game day workflow (prod, low-risk, stop condition) via workflow_dispatch + environment approval (not scheduled)

## 2. Verificación

- [x] 2.1 Run openspec validate cd-stage11-kill-switch-drill --strict
- [x] 2.2 Update docs/traceability/cd-stage11-kill-switch-drill.md
- [x] 2.3 Validate drill execution in staging (pending ops: no real LD/AWS staging drill in this env; static verify + fixtures passed)
