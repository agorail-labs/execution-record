# Independent rerun

Everything needed to reproduce the checker results and the real-object
runs, without the author's machine state.

## 1. Checker and conformance suite (no network, no installs)

Requires Node.js ≥ 20 only; the checker has zero dependencies.

```sh
tar xzf execution-record-v0.1-rerun.tar.gz
cd execution-record
npm test            # 29 conformance cases, all passing
node src/cli.mjs examples/case-20-protocol-jwt-offers/record.json \
                 examples/case-20-protocol-jwt-offers/trust.json
```

## 2. Real-object runs

Pinned upstream sources (clone at exactly these commits):

- UCP samples `3a104e5ec8a6002a158e09add27f17ae417845e4`, UCP Python
  SDK `e6f71cba57c323ae880b73da19fd4accd2eb56f1` (runs 1/2/2b and the
  v2 release reruns).
- AP2 samples `e1ea56db72a6385bce3e5c1112b3a56ce60acb43` (run 3;
  requires a Google model key and model calls — see RESULTS.md for
  the credential-surrogate and egress arrangement used originally;
  the run is not reproducible credential-free, by the sample's
  design).
- ACP Payment Module `a4fff5a64b6af0fa5e40ef92c7f4dfa681753d0d`
  (run 4; `npm ci` against its committed lockfile).

Python/Node package integrity: `runs/INSTALL-HASHES.sha256` lists the
SHA-256 of every wheel/archive installed for runs 1–3 and the ACP
lockfile hash for run 4. Install with `--no-index` from a local
wheelhouse built to that manifest.

Isolation used originally: scenario processes inside `unshare -rn`
(fresh network namespace, loopback only); the RFC 3161 lodgement is
the single external contact in runs 2/2b and sends only the digest
(`runs/tsa_lodge.py`, standard library alone). Run 3's isolation and
model-egress arrangement are described in RESULTS.md.

To re-check the release run 2b record, first produce the auditor's
verified timestamp receipt from the stored token, then run the checker
with all three auditor inputs:

```sh
node scripts/verify-timestamp.mjs runs/run2b-v3
node src/cli.mjs runs/run2b-v3/record.json runs/run2b-v3/trust.json \
                 runs/run2b-v3/verified-receipts.json
```

Without the receipts file the same command returns both offers
asserted: the checker does not take the commitment's time from the
record.

Per-run inputs and outputs are in `runs/run1-v2`, `runs/run2-v2`,
`runs/run2b-v3` (the release set; `run2b-v2` is kept as history), `runs/run3/rep{1,2,3}` and
`runs/run4`: raw protocol objects (`state.json`, `completion.json`,
`webhook.json` where captured), the built `record.json`, the
auditor's `trust.json` where applicable, and the checker's
`checker-output.json` to compare against.
