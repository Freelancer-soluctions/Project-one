# Stage 11 — Runtime Security Falco (modern eBPF)

Change `cd-stage11-runtime-security-falco`. **conditional-ADVISORY con regla
N/A explícita**: la plataforma actual es **ECS Fargate**, que no expone el
kernel del host, BTF ni capabilities. Falco modern eBPF no puede ejecutarse en
Fargate, así que el control es **N/A** en la plataforma actual y se reclasifica
a conditional-ADVISORY (ver proposal y ADR-003 en `design.md`). Config SSOT:
`config/runtime-security-falco.json`.

## 1. Spike: factibilidad de eBPF en la plataforma (task 1.1; ADR-003)

- **Decisión**: la infraestructura del proyecto es **ECS Fargate**
  (`infrastructure/modules/ecs`, `launch_type = "FARGATE"`, sin EKS ni nodos
  EC2). Plataforma declarada: `ecs-fargate`.
- **Regla N/A explícita**: «ECS Fargate does not expose the host kernel, BTF or
  capabilities: Falco modern eBPF runtime monitoring is N/A on the current
  platform (conditional-ADVISORY).»
- **Consecuencia**: el veredicto operativo es **conditional-ADVISORY**. Los
  assets de despliegue quedan preparados para un futuro **EKS / EC2 node
  group**; **no** se aplican en Fargate.
- **Alternativas descartadas**: GuardDuty y Sysdig son de pago (fuera de
  alcance, presupuesto 0); el driver de kernel (kmod) no es viable en Fargate.

## 2. Verificación de BTF con bpftool (task 1.2)

- Requisitos del driver modern eBPF: kernel **≥ 5.8**, **BTF** y **BPF ring
  buffer** (ADR-001).
- Script de verificación en nodo real: `deploy/security/falco/check-btf.sh`.
  Comprueba:
  - `/sys/kernel/btf/vmlinux` legible;
  - `bpftool feature probe kernel` disponible y con soporte de **BTF** y
    **ring buffer**.
  - Sale con código 0 e imprime `FALCO_BTF_AVAILABLE=true` solo si todo pasa;
    si falla imprime `FALCO_BTF_AVAILABLE=false` y sale con código 1.
- **Resultado (documentado)**: **no ejecutado en un nodo real** en este entorno.
  En ECS Fargate no hay nodo accesible; el estado queda
  `unverified-pending-real-node` con resultado `not-run-on-fargate`. **No** se
  verificó BTF en un nodo EKS/EC2 real. Antes de activar en un futuro
  EKS/EC2, ejecutar el script en cada tipo de nodo y poner
  `vars.BTF_AVAILABLE=true` solo si pasa.

## 3. Despliegue Falco con modern eBPF y capabilities (task 1.3; ADR-001)

- Assets: `deploy/security/falco/falco-values.yaml` (chart
  `falcosecurity/falco`, controller `DaemonSet`, namespace `security`).
- Driver: `driver.kind: modern_ebpf` con
  `driver.modernEbpf.leastPrivileged: true`. El driver de kernel (kmod) no se
  usa.
- Capabilities requeridas (least-privileged): `CAP_SYS_BPF`,
  `CAP_SYS_PERFMON`, `CAP_SYS_RESOURCE` y `CAP_SYS_PTRACE`. En los values se
  declaran con los nombres de Kubernetes (`BPF`, `PERFMON`, `SYS_RESOURCE`,
  `SYS_PTRACE`) y `privileged: false`.
- **Estado**: `prepared-not-applied` (`applied: false`). No se desplegó Falco
  en un cluster real: ECS Fargate es N/A y no hay EKS/EC2 en este entorno.

## 4. Tuning de reglas ruidosas y volumen de alertas (task 1.4)

- `falco.priority: notice` y `json_output: true` para descartar alertas
  informativas/debug y permitir el enrutado estructurado.
- `customRules` (`tuned-rules.yaml`) con overrides sobre las reglas ruidosas:
  `Read sensitive file untrusted`, `Write below etc`, `Run shell untrusted`
  (deshabilitada) y `Create Hardlink to Sensitive File` (deshabilitada).
- Política de volumen: `maxAlertsPerHour: 60` y rate limit `maxPerMinute: 10`,
  `burst: 30` en `config/runtime-security-falco.json`.
- `evaluateAlertVolume({ alertsPerHour, maxAlertsPerHour })` acepta volumen
  dentro del umbral y rechaza volumen excedido; los tests cubren ambos casos.
- **Estado**: `unverified-pending-live-cluster`. El volumen real de alertas
  **no se verificó en un cluster en vivo** (pendiente de tuning con tráfico
  real cuando exista EKS/EC2).

## 5. Routing de alertas al canal RESPONSE (task 1.5; ADR-004)

- **Canal**: **RESPONSE**, a través de `cd-stage11-incident-response-alerting`.
  Falcosidekick publica en el topic SNS `project-one-{environment}-alerts`
  (`INCIDENT_RESPONSE_SNS_TOPIC_ARN`), que notifica al on-call.
- Configuración: `falcosidekick.enabled: true` con salida AWS SNS
  (`aws.sns.topicarn: '${INCIDENT_RESPONSE_SNS_TOPIC_ARN}'`); sustituir las
  variables con `envsubst` antes de `helm install`.
- Runbook asociado: `docs/runbooks/incidents/falco.md` (severidad por defecto
  **SEV1**). El runbook ya está referenciado en
  `config/incident-response-alerting.json`.

## 6. Skip condicional BTF_AVAILABLE (task 2.3; ADR-002)

- **CI (`deploy.yml`)**: job `cd-stage11-runtime-security-falco` con
  `if: success() && vars.BTF_AVAILABLE == 'true'`. Sin BTF (o en ECS Fargate)
  el job queda **skipped** (no failure, no bloquea). Con
  `BTF_AVAILABLE=true` corre
  `node scripts/ci/runtime-security-falco.mjs verify` y sube
  `evidence-stage11-runtime-security-falco-<run_id>` (90 días).
- **Skip path**: `scripts/ci/runtime-security-falco.mjs activation
--btf-available <true|false>` devuelve `PASS` con `true` y `SKIPPED` con
  cualquier otro valor (exit 0 en ambos). Tests cubren el escenario BTF
  ausente.
- **Agregador**: contrato exportado en `STAGE11_AGGREGATOR_REGISTRATION`
  (`mode: stage11-monitoring`, `root: stage11-complete`,
  `conditionalSkip: { flag: BTF_AVAILABLE, skipWhen: BTF_AVAILABLE != 'true' }`);
  `ci-stage11-aggregator-topology` debe registrarlo.

## 7. Verificación y pruebas (tasks 2.1, 2.2)

- `node scripts/ci/runtime-security-falco.mjs verify --config config/runtime-security-falco.json --out stage11-reports/runtime-security-falco.json`:
  valida config (plataforma N/A, driver modern_ebpf/BTF, caps, BTF
  bpftool, tuning, routing RESPONSE, skip BTF_AVAILABLE), `design.md`, values
  Helm, script BTF, runbook/incident-response, docs, trazabilidad, job de
  `deploy.yml`, skip path y contrato de agregador. Exit 0 `PASS`, 1 `FAIL`,
  2 uso/lectura/escritura.
- `scripts/ci/runtime-security-falco.test.mjs`: config y rechazos, assets de
  despliegue (driver/caps/tuning/routing), skip path, volumen de alertas,
  `verify` sobre el repo real y fallos cerrados, wiring del job, docs y CLI.
- **Validación del skip BTF (task 2.3)**: validada localmente con tests y CLI
  (`--btf-available false` → `SKIPPED`, exit 0). **No** se ejecutó el script
  en un nodo real ni con un cluster EKS/EC2.
- **Límites**: no se desplegó Falco, no se verificó BTF con bpftool en un nodo
  real, no se midió el volumen de alertas en vivo y no se enviaron alertas
  reales a SNS/RESPONSE en este entorno.
