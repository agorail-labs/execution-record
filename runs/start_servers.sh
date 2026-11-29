#!/usr/bin/env bash
# Start both UCP reference merchant instances for a run directory.
# Usage: start_servers.sh RUNDIR   (expects RUNDIR/data-a, RUNDIR/data-b)
# Runs in the foreground of the caller's (isolated) shell; servers are
# backgrounded within it and killed when the shell exits.
set -euo pipefail
RUN="$1"
ROOT=/home/hatch/workspace/execution-record/runs
SRV=$ROOT/vendor/ucp-samples/rest/python/server
PY=$ROOT/env-ucp/bin/python
cd "$SRV"
for inst in a b; do
  mkdir -p "$RUN/db-$inst"
  if [ ! -f "$RUN/db-$inst/products.db" ]; then
    $PY import_csv.py --products_db_path="$RUN/db-$inst/products.db" \
      --transactions_db_path="$RUN/db-$inst/transactions.db" \
      --data_dir="$RUN/data-$inst" >/dev/null
  fi
done
# Servers run with proxy variables stripped: inside the isolated
# namespace there is no external network for a proxy to reach, and the
# inherited *_proxy values break the server's own httpx (it fails to
# parse the IPv6 no_proxy entries and the profile fetch dies). Run
# configuration only; no reference software is modified.
export -n http_proxy https_proxy HTTP_PROXY HTTPS_PROXY all_proxy ALL_PROXY 2>/dev/null || true
unset http_proxy https_proxy HTTP_PROXY HTTPS_PROXY all_proxy ALL_PROXY no_proxy NO_PROXY
$PY server.py --products_db_path="$RUN/db-a/products.db" --transactions_db_path="$RUN/db-a/transactions.db" --port=8182 >"$RUN/server-a.log" 2>&1 &
$PY server.py --products_db_path="$RUN/db-b/products.db" --transactions_db_path="$RUN/db-b/transactions.db" --port=8183 >"$RUN/server-b.log" 2>&1 &for p in 8182 8183; do
  for i in $(seq 1 60); do
    if curl -s -o /dev/null "http://127.0.0.1:$p/.well-known/ucp"; then break; fi
    sleep 0.5
  done
  curl -s -o /dev/null -w "port $p discovery HTTP %{http_code}\n" "http://127.0.0.1:$p/.well-known/ucp"
done
