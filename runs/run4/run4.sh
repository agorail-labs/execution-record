#!/bin/bash
# Run 4 (ACP) inside a fresh network namespace: loopback only.
set -u
RUN=/home/hatch/workspace/execution-record/runs/run4
export RUN_DIR=$RUN
ip link set lo up 2>/dev/null
cd "$RUN/build"
PORT=8301 COMMERCE_CONFIG=$RUN/config-a.json ORDER_WEBHOOK_SECRET=${ORDER_WEBHOOK_SECRET_A:?set ORDER_WEBHOOK_SECRET_A} ACP_BEARER_TOKEN=${ACP_BEARER_TOKEN:?set ACP_BEARER_TOKEN} \
  node dist/server.js > $RUN/server-a.log 2>&1 &
PORT=8302 COMMERCE_CONFIG=$RUN/config-b.json ORDER_WEBHOOK_SECRET=${ORDER_WEBHOOK_SECRET_B:?set ORDER_WEBHOOK_SECRET_B} ACP_BEARER_TOKEN=${ACP_BEARER_TOKEN:?set ACP_BEARER_TOKEN} \
  node dist/server.js > $RUN/server-b.log 2>&1 &
for p in 8301 8302; do
  for i in $(seq 1 40); do
    code=$(curl -s -o /dev/null -w "%{http_code}" -X POST http://127.0.0.1:$p/checkout_sessions \
      -H 'Content-Type: application/json' -H 'API-Version: 2026-04-17' -d '{"items":[]}' 2>/dev/null)
    [ "$code" != "000" ] && break
    sleep 0.5
  done
  echo "port $p ready (probe HTTP $code)"
done
node $RUN/buyer4.mjs
rc=$?
kill %1 %2 2>/dev/null
exit $rc
