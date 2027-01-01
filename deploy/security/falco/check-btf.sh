#!/usr/bin/env bash
# Stage 11 — Falco modern eBPF BTF gate (task 1.2).
# Change `cd-stage11-runtime-security-falco`.
#
# Run this ON A REAL EKS/EC2 NODE (not ECS Fargate; Fargate has no host
# kernel access). It checks:
#   - /sys/kernel/btf/vmlinux exists (kernel BTF)
#   - bpftool is installed and reports BTF + BPF ring buffer support
#
# Exit 0 and print `FALCO_BTF_AVAILABLE=true` only when all checks pass.
# Otherwise exit 1 and print `FALCO_BTF_AVAILABLE=false` with the reason.
set -euo pipefail

BTF_PATH="/sys/kernel/btf/vmlinux"

fail() {
  echo "FALCO_BTF_AVAILABLE=false ($1)"
  exit 1
}

if [ ! -r "$BTF_PATH" ]; then
  fail "missing $BTF_PATH"
fi

if ! command -v bpftool >/dev/null 2>&1; then
  fail "bpftool not installed"
fi

KERNEL="$(uname -r)"
PROBE="$(bpftool feature probe kernel 2>&1 || true)"

if ! printf '%s' "$PROBE" | grep -qiE '(^|[[:space:]])BTF([[:space:]]|$|:)'; then
  fail "bpftool reports no BTF support (kernel $KERNEL)"
fi

if ! printf '%s' "$PROBE" | grep -qiE "ring[ _-]?buf"; then
  fail "bpftool reports no BPF ring buffer support (kernel $KERNEL)"
fi

echo "FALCO_BTF_AVAILABLE=true (kernel $KERNEL, BTF + BPF ring buffer)"
