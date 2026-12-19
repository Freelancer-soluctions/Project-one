# Tasks - cd-stage10-traffic-router

- [ ] 1.1 Crear job cd-stage10-traffic-router en deploy.yml con needs:[cd-stage10-canary-strategy], if: success().
- [ ] 1.2 Verificar AWS LB Controller >=1.1.5, IP mode, --aws-region, permisos ELB de lectura.
- [ ] 1.3 Spike/decision task: ADR ALB vs Gateway API (cerrar [decision pendiente]).
- [ ] 1.4 Documentar modo best-effort sin router.
- [ ] 2.1 Smoke test del router (target group healthy).
- [ ] 3.1 actionlint.
- [ ] 3.2 openspec validate cd-stage10-traffic-router --strict.
- [ ] 4.1 Actualizar docs/traceability/cd-stage10-traffic-router.md.
