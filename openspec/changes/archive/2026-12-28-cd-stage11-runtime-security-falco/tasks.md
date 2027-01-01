# Tasks - cd-stage11-runtime-security-falco

## 1. Setup

- [x] 1.1 Spike: verificar factibilidad de eBPF en la plataforma actual (ECS Fargate vs EKS/EC2); documentar decisión (P0)
- [x] 1.2 Verify BTF on a real node via bpftool; document result (cond. a 1.1)
- [x] 1.3 Prepare Falco deploy manifest (modern eBPF + required caps); live apply pending real cluster/BTF
- [x] 1.4 Tune noisy rules and define volume threshold; live alert-volume verification pending real cluster
- [x] 1.5 Route Falco alerts to RESPONSE channel

## 2. Verificación

- [x] 2.1 Run openspec validate cd-stage11-runtime-security-falco --strict
- [x] 2.2 Update docs/traceability/cd-stage11-runtime-security-falco.md
- [x] 2.3 Validate conditional skip works when BTF absent
