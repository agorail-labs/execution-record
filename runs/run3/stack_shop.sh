#!/usr/bin/env bash
# Shop stack (run 3): credentials provider + scripted buyer, inside ONE
# fresh user+network namespace (loopback only). Bridges:
#   127.0.0.1:8888  -> $SOCKS/proxy.sock        (egress filter proxy)
#   127.0.0.1:18001 -> $SOCKS/merchant-a.sock   (merchant A)
#   127.0.0.1:18002 -> $SOCKS/merchant-b.sock   (merchant B)
#   $SOCKS/cp.sock  -> 127.0.0.1:8002           (processor callbacks to CP)
# Waits for all three agent cards, then runs the buyer and records its
# exit code in $REP/logs/buyer-rc.txt.
# Args: <rep> ; env: RUN3_SURR (credential surrogate value)
set -uo pipefail
REP=$1
RUNS=/home/hatch/workspace/execution-record/runs
VENDOR=$RUNS/vendor/ap2/code/samples/python
PY=$RUNS/env-ap2/bin/python
SOCKS=$REP/socks
mkdir -p "$SOCKS" "$REP/logs"
ip link set lo up

socat TCP-LISTEN:8888,bind=127.0.0.1,reuseaddr,fork UNIX-CONNECT:$SOCKS/proxy.sock > "$REP/logs/socat-proxy-shop.log" 2>&1 &
socat TCP-LISTEN:18001,bind=127.0.0.1,reuseaddr,fork UNIX-CONNECT:$SOCKS/merchant-a.sock > "$REP/logs/socat-ma.log" 2>&1 &
socat TCP-LISTEN:18002,bind=127.0.0.1,reuseaddr,fork UNIX-CONNECT:$SOCKS/merchant-b.sock > "$REP/logs/socat-mb.log" 2>&1 &
socat UNIX-LISTEN:$SOCKS/cp.sock,reuseaddr,fork TCP:127.0.0.1:8002 > "$REP/logs/socat-cp-shop.log" 2>&1 &

mkdir -p "$REP/work/cp/.logs"
(cd "$REP/work/cp" && env -i PATH=/usr/bin:/bin HOME="$REP/home" PYTHONDONTWRITEBYTECODE=1 \
  TEMP_DB_DIR="$REP/db-shop" \
  AGENT_PROVIDER_PUBLIC_KEY_PATH="$REP/db-shop/agent_provider_signing_key.pub" \
  GOOGLE_API_KEY="$RUN3_SURR" SSL_CERT_FILE=/run/hatch/egress-tls/ca-bundle.pem REQUESTS_CA_BUNDLE=/run/hatch/egress-tls/ca-bundle.pem \
  HTTPS_PROXY="http://127.0.0.1:8888" HTTP_PROXY="http://127.0.0.1:8888" \
  https_proxy="http://127.0.0.1:8888" http_proxy="http://127.0.0.1:8888" NO_PROXY="localhost,127.0.0.1" no_proxy="localhost,127.0.0.1" \
  PYTHONPATH="$VENDOR/src" "$PY" -m roles.credentials_provider_agent) > "$REP/logs/cp.log" 2>&1 &
CP_PID=$!

ok=1
for url in "http://127.0.0.1:18001/a2a/merchant_agent/.well-known/agent-card.json" "http://127.0.0.1:18002/a2a/merchant_agent/.well-known/agent-card.json" "http://127.0.0.1:8002/a2a/credentials_provider/.well-known/agent-card.json"; do
  ready=0
  for i in $(seq 1 90); do
    if curl -s -o /dev/null -w "%{http_code}" "$url" 2>/dev/null | grep -q 200; then ready=1; break; fi
    sleep 1
  done
  [ "$ready" = 1 ] || ok=0
done
echo "cards ready: $ok" > "$REP/logs/cards.txt"

if [ "$ok" = 1 ]; then
  env -i PATH=/usr/bin:/bin HOME="$REP/home" PYTHONDONTWRITEBYTECODE=1 \
    TEMP_DB_DIR="$REP/db-shop" PYTHONPATH="$VENDOR/src" \
    "$PY" "$RUNS/run3/buyer3.py" "$REP/buyer" \
    "http://127.0.0.1:18001/a2a/merchant_agent" \
    "http://127.0.0.1:18002/a2a/merchant_agent" \
    "http://127.0.0.1:8002/a2a/credentials_provider" \
    > "$REP/logs/buyer-stdout.jsonl" 2> "$REP/logs/buyer-stderr.log"
  echo $? > "$REP/logs/buyer-rc.txt"
else
  echo 99 > "$REP/logs/buyer-rc.txt"
fi
kill $CP_PID 2>/dev/null
