# Tasks - cd-stage11-runtime-security-falco

## 1. Setup

- [ ] 1.1 Spike: verificar factibilidad de eBPF en la plataforma actual (ECS Fargate vs EKS/EC2); documentar decisión (P0)
- [ ] 1.2 Verify BTF on a real node via bpftool; document result (cond. a 1.1)
- [ ] 1.3 Deploy Falco with modern eBPF driver and required caps
- [ ] 1.4 Tune noisy rules; verify alert volume acceptable
- [ ] 1.5 Route Falco alerts to RESPONSE channel

## 2. Verificación

- [ ] 2.1 Run openspec validate cd-stage11-runtime-security-falco --strict
- [ ] 2.2 Update docs/traceability/cd-stage11-runtime-security-falco.md
- [ ] 2.3 Validate conditional skip works when BTF absent
