#!/usr/bin/env bash
# Run 3 repetition driver (host side).
# Usage: run_rep.sh <rep-dir>   (env: RUN3_SURR_FILE)
#
# Host side runs only: the egress filter proxy (127.0.0.1:8889, allowlist
# generativelanguage.googleapis.com:443, chained via the VM egress
# proxy) and a Unix-socket bridge into the agent namespaces. Every
# agent process runs in a fresh loopback-only namespace (see
# stack_merchant.sh / stack_shop.sh); the filter proxy is the only path
# from any agent to the model service, and its log is the run's record
# of model-service contact.
set -uo pipefail
REP=$(realpath -m "$1")
RUNS=/home/hatch/workspace/execution-record/runs
VENDOR=$RUNS/vendor/ap2/code/samples/python
export RUN3_SURR=$(cat "$RUN3_SURR_FILE")
mkdir -p "$REP"/{db-a,db-b,db-shop,buyer,logs,home,socks}

for s in a b; do
  rm -rf "$REP/stack-$s"
  cp -r "$VENDOR" "$REP/stack-$s"
done
python3 - "$REP" <<'PYEOF'
import json, sys
rep = sys.argv[1]
for s, url in (("a", "http://127.0.0.1:18001/a2a/merchant_agent"),
               ("b", "http://127.0.0.1:18002/a2a/merchant_agent")):
    p = f"{rep}/stack-{s}/src/roles/merchant_agent/agent.json"
    card = json.load(open(p))
    card["url"] = url
    json.dump(card, open(p, "w"), indent=2)
PYEOF
# Evidence: the two merchant stacks differ from the pinned sample tree
# only in agent.json (data).
{ diff -rq "$VENDOR/src" "$REP/stack-a/src" || true
  diff -rq "$VENDOR/src" "$REP/stack-b/src" || true
} > "$REP/logs/stack-diff.txt" 2>&1

$RUNS/env-ap2/bin/python "$RUNS/run3/filter_proxy.py" 127.0.0.1 8889 hatch-egress-proxy 3128 "$REP/logs/proxy.log" &
PROXY_PID=$!
socat UNIX-LISTEN:$REP/socks/proxy.sock,reuseaddr,fork TCP:127.0.0.1:8889 > "$REP/logs/socat-proxy-host.log" 2>&1 &
BRIDGE_PID=$!

unshare -rn bash "$RUNS/run3/stack_merchant.sh" "$REP" a > "$REP/logs/stack-a-driver.log" 2>&1 &
A_PID=$!
unshare -rn bash "$RUNS/run3/stack_merchant.sh" "$REP" b > "$REP/logs/stack-b-driver.log" 2>&1 &
B_PID=$!
unshare -rn bash "$RUNS/run3/stack_shop.sh" "$REP" > "$REP/logs/stack-shop-driver.log" 2>&1 &
SHOP_PID=$!

# The shop stack writes buyer-rc.txt when the buyer finishes.
for i in $(seq 1 300); do
  [ -f "$REP/logs/buyer-rc.txt" ] && break
  sleep 5
done
sleep 3
kill $SHOP_PID $A_PID $B_PID $BRIDGE_PID $PROXY_PID 2>/dev/null
pkill -f "$REP/stack-" 2>/dev/null; pkill -f "roles.credentials_provider_agent" 2>/dev/null
pkill -f "roles.merchant" 2>/dev/null
wait 2>/dev/null
cat "$REP/logs/buyer-rc.txt" 2>/dev/null || echo "TIMEOUT"
