# cd-stage11-runtime-security-falco Specification

## Purpose

Deploys Falco modern eBPF runtime security monitoring with conditional activation based on BTF availability.

## Requirements

### Requirement: Falco modern eBPF shall be deployable

The system SHALL deploy Falco using the modern eBPF driver requiring kernel ≥5.8 with BTF and ring buffer.

#### Scenario: eBPF available

- **WHEN** BTF is present and capabilities granted
- **THEN** Falco runs with modern eBPF driver

### Requirement: Required capabilities shall be granted

The system SHALL grant CAP_SYS_BPF, CAP_SYS_PERFMON, CAP_SYS_RESOURCE and CAP_SYS_PTRACE to the Falco workload.

#### Scenario: Caps granted

- **WHEN** Falco is deployed
- **THEN** all four capabilities are present

### Requirement: BTF verification shall gate activation

Activation SHALL be gated on a bpftool check confirming BTF/ring buffer support; if absent, the job is conditionally skipped.

#### Scenario: BTF absent

- **WHEN** bpftool check fails
- **THEN** the Falco job is skipped (not failed) and documented

#### Scenario: Platform does not support eBPF (Fargate N/A)

- **WHEN** the runtime platform is ECS Fargate (no host BTF access)
- **THEN** the change is recorded as conditional-ADVISORY N/A and activation is skipped (not failed) until platform supports it

### Requirement: Alerts shall be routed to RESPONSE

Falco alerts SHALL be routed to the RESPONSE channel for incident handling.

#### Scenario: Alert routing

- **WHEN** Falco detects an event
- **THEN** an alert is delivered to RESPONSE
