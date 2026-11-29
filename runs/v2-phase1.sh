#!/bin/bash
# Phase 1 for a v2 UCP rerun: start both instances, buyer prepare.
set -eu
RUN="$1"
ROOT=/home/hatch/workspace/execution-record/runs
ip link set lo up 2>/dev/null || true
bash "$ROOT/start_servers.sh" "$RUN"
"$ROOT/env-ucp/bin/python" "$ROOT/buyer.py" prepare --out "$RUN"
echo "PHASE1_DONE $RUN"
