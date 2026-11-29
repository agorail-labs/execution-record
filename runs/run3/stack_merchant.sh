#!/usr/bin/env bash
# Merchant stack (run 3): runs inside ONE fresh user+network namespace
# (unshare -rn). The namespace has loopback only — no route anywhere.
# Bridges to the outside are socat forwarders over Unix sockets on the
# shared filesystem:
#   127.0.0.1:8888 -> $SOCKS/proxy.sock   (egress filter proxy, host side)
#   127.0.0.1:8002 -> $SOCKS/cp.sock      (credentials provider callbacks)
#   $SOCKS/merchant-$S.sock -> 127.0.0.1:8001 (buyer reaches this merchant)
# Args: <rep> <s:a|b> ; env: RUN3_SURR (credential surrogate value)
set -uo pipefail
REP=$1; S=$2
RUNS=/home/hatch/workspace/execution-record/runs
VENDOR=$RUNS/vendor/ap2/code/samples/python
PY=$RUNS/env-ap2/bin/python
SOCKS=$REP/socks
mkdir -p "$SOCKS" "$REP/logs"
ip link set lo up

socat TCP-LISTEN:8888,bind=127.0.0.1,reuseaddr,fork UNIX-CONNECT:$SOCKS/proxy.sock > "$REP/logs/socat-proxy-$S.log" 2>&1 &
socat TCP-LISTEN:8002,bind=127.0.0.1,reuseaddr,fork UNIX-CONNECT:$SOCKS/cp.sock > "$REP/logs/socat-cp-$S.log" 2>&1 &
socat UNIX-LISTEN:$SOCKS/merchant-$S.sock,reuseaddr,fork TCP:127.0.0.1:8001 > "$REP/logs/socat-merchant-$S.log" 2>&1 &

mkdir -p "$REP/work/merchant-$S/.logs" "$REP/work/processor-$S/.logs"
(cd "$REP/work/merchant-$S" && env -i PATH=/usr/bin:/bin HOME="$REP/home" PYTHONDONTWRITEBYTECODE=1 \
  TEMP_DB_DIR="$REP/db-$S" MERCHANT_SIGNING_KEY_PATH="$REP/db-$S/merchant_signing_key.pem" \
  AGENT_PROVIDER_PUBLIC_KEY_PATH="$REP/db-shop/agent_provider_signing_key.pub" \
  GOOGLE_API_KEY="$RUN3_SURR" SSL_CERT_FILE=/run/hatch/egress-tls/ca-bundle.pem REQUESTS_CA_BUNDLE=/run/hatch/egress-tls/ca-bundle.pem \
  HTTPS_PROXY="http://127.0.0.1:8888" HTTP_PROXY="http://127.0.0.1:8888" \
  https_proxy="http://127.0.0.1:8888" http_proxy="http://127.0.0.1:8888" NO_PROXY="localhost,127.0.0.1" no_proxy="localhost,127.0.0.1" \
  PYTHONPATH="$REP/stack-$S/src" "$PY" -m roles.merchant_agent) > "$REP/logs/merchant-$S.log" 2>&1 &

(cd "$REP/work/processor-$S" && env -i PATH=/usr/bin:/bin HOME="$REP/home" PYTHONDONTWRITEBYTECODE=1 \
  TEMP_DB_DIR="$REP/db-$S" \
  AGENT_PROVIDER_PUBLIC_KEY_PATH="$REP/db-shop/agent_provider_signing_key.pub" \
  GOOGLE_API_KEY="$RUN3_SURR" SSL_CERT_FILE=/run/hatch/egress-tls/ca-bundle.pem REQUESTS_CA_BUNDLE=/run/hatch/egress-tls/ca-bundle.pem \
  HTTPS_PROXY="http://127.0.0.1:8888" HTTP_PROXY="http://127.0.0.1:8888" \
  https_proxy="http://127.0.0.1:8888" http_proxy="http://127.0.0.1:8888" NO_PROXY="localhost,127.0.0.1" no_proxy="localhost,127.0.0.1" \
  PYTHONPATH="$VENDOR/src" "$PY" -m roles.merchant_payment_processor_agent) > "$REP/logs/processor-$S.log" 2>&1 &

wait
