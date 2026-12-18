# Spec - ci-stage8-security-rate-limit-load

## ADDED Requirements

### Requirement: Rate-limit under legitimate load (conditional)

When staging has rate-limit active, load and spike tests MUST verify that legitimate load does NOT trigger unexpected 429/503, with a dedicated counter distinguishing expected (limit exceeded by design) vs unexpected (within limit) 429s, per test identity (user/token).

#### Scenario: Unexpected 429 under legitimate load -> fail

- WHEN a 429 occurs within the offered rate (below the configured limit)
- THEN the run fails (unexpected rate-limit hit).

#### Scenario: No rate-limit in staging -> skip

- WHEN staging has no rate-limit active
- THEN the job is marked N/A (authorized conditional skip).

#### Scenario: Unexpected 503 under legitimate load -> fail

- WHEN a 503 occurs within the offered rate (below the configured limit)
- THEN the run fails (unexpected rate-limit/service degradation).

#### Scenario: Exemption by IP rejected by policy gate

- WHEN an exemption is configured by IP
- THEN the Conftest/Kyverno policy gate (cd-stage9-policy-waf-ingress) rejects it.

### Requirement: Endpoints with identity use identity-based limit; without identity use IP-based limit

Endpoints with identity (API) MUST be tested with multiple identities (header/cookie). Endpoints without identity (login/OTP) MUST be tested with a single IP and offered rate below the limit.

#### Scenario: Login endpoint tested with 1 IP below limit

- WHEN testing login/OTP
- THEN offered rate < limit and the generator uses a single IP.

### Requirement: Exemption only via secret header in staging scope-down

An exemption (scope-down) MUST use a secret header in STAGING only, registered in the manifest. IP-based exemption is NOT allowed (runners have no stable IP). Never in production.

#### Scenario: IP-based exemption attempted -> rejected

- WHEN an exemption is configured by IP
- THEN the policy gate rejects it.
