#!/bin/bash
# Phase 2 for a v2 UCP rerun: restart both instances on the same DBs,
# buyer complete; for run2b-v2 also capture the signing instance's
# discovery profile.
set -eu
RUN="$1"
ROOT=/home/hatch/workspace/execution-record/runs
ip link set lo up 2>/dev/null || true
bash "$ROOT/start_servers.sh" "$RUN"
"$ROOT/env-ucp/bin/python" "$ROOT/buyer.py" complete --state "$RUN"
case "$(basename "$RUN")" in
  run2b*) curl -s "http://127.0.0.1:8183/.well-known/ucp" > "$RUN/discovery-complete.json"; echo "discovery captured" ;;
esac
echo "PHASE2_DONE $RUN"
