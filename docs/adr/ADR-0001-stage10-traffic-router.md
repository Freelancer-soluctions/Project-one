# ADR-0001 — Traffic router for Stage 10 canary weights (ALB vs Gateway API)

- Status: Accepted
- Date: 2026-12-20
- Decision: ALB
- Change: `cd-stage10-traffic-router`

## Context

Stage 10 shifts canary traffic 5 → 25 → 50 → 100% with Argo Rollouts
(`deploy/argo-rollouts/rollout.yaml`). Without a traffic router, weights are
best-effort by replica count only; real percentage weights need a router that
Argo Rollouts can drive. The candidates are AWS Load Balancer Controller
(ALB) and Gateway API.

## Decision

**ALB is the blocking default path** for real canary weights (D1):

- AWS Load Balancer Controller **>= 1.1.5**.
- **IP mode** (`targetType: ip`).
- Controller configured with `--aws-region` (the controller needs the region
  to discover the target group).
- Controller has **ELB read permissions**:
  `elasticloadbalancing:DescribeTargetGroups` and
  `elasticloadbalancing:DescribeTargetHealth`.
- Target group is **healthy** (all targets healthy).

If any of these is missing or the target group is not healthy, the job
`cd-stage10-traffic-router` fails closed (`exit 1`).

**Gateway API remains advisory** (D2). This ADR closes the "pending decision"
spike in favor of ALB. Selecting Gateway API later requires a new accepted ADR
that states `Decision: Gateway API`; only then does the router job treat
Gateway API as blocking (and require `gatewayReady=true`).

## Without a router (D4)

When no router is configured (`STAGE10_TRAFFIC_ROUTER=none` or `auto` without
ALB status), the canary runs in **best-effort mode by replica** and the job
records `N/A` (`exit 0`). This mode is documented in
`docs/ci-cd/stage10-traffic-router.md` §3. It does not block the release, but
it does not promise real traffic percentages.

## Consequences

- Real weights require the ALB controller, IP mode, region, ELB read
  permissions, and a healthy target group.
- Missing ELB permissions fail closed; there is no bypass.
- Gateway API does not block until a new ADR selects it.
- The canary analysis (`cd-stage10-canary-analysis-rollback`) consumes the
  router readiness through `needs: [cd-stage10-traffic-router]`.
