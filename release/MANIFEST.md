# Execution Record — release package v0.1.0-experimental.9

Contents of this release:

- `spec/execution-record-v0.1.md` — the record specification (six
  parts, computed evidence levels, six checks, three unstated-value
  rules, trust-input rule, limits).
- `schema/execution_record.schema.json` — the JSON Schema.
- `src/checker.mjs`, `src/cli.mjs` — the reference checker (zero
  dependencies, Node ≥ 20).
- `scripts/verify-timestamp.mjs` — the verification step that produces
  the auditor's verified timestamp receipts (`openssl ts -verify`).
- `research/PROTOCOL-TABLE.md` — the full ten-by-four protocol table.
- `examples/` — 38 conformance cases, each with `record.json`,
  `expected.json`, the auditor's separate `trust.json` (committed cases
  also carry a verified timestamp receipt inside the auditor input), and notes.
  All signatures and outside parties in the fixtures are SIMULATED.
- `conformance/CONFORMANCE.md` — the case table.
- `validation/test-output.txt` — the suite output (38/38).
- `runs/RESULTS.md` — the real-object runs report: UCP runs 1, 2, 2b
  (release set: `run1-v2`, `run2-v2`, `run2b-v3`), AP2 run 3 (three
  repetitions), ACP run 4, with pinned upstream commits and install
  hashes (`runs/INSTALL-HASHES.sha256`).
- `release/CHANGE-NOTES-experimental.9.md` — what experimental.9
  corrects (times compared as text; first-of-several receipts), in
  plain terms, with the statement that no published result is
  affected.
- `validation/experimental9-expectations.md` and
  `validation/experimental9-rerun.md` — the expectations written
  before the experimental.9 code change, and the item-by-item rerun
  of every published fixture, check and count against
  experimental.8.
- `release/REFERENCES.md` — the reference list.
- `release/RERUN.md` — independent-rerun instructions.
- `release/pull-requests/` — two staged upstream drafts (AP2
  samples: unsigned Payment Receipt; UCP samples: AP2 Mandates
  extension not implemented). NOT filed.

Distribution for independent rerun: `execution-record-v0.1-rerun.tar.gz`
(a `git archive` of the tagged tree; its SHA-256 is recorded with
the release tag's commit and in the release report, not inside the
tarball itself).

Pre-push tree audit: no credentials, no credential-surrogate values,
no proxy logs, no private keys and no members-only material in the
tree or its history (history rewritten with git-filter-repo to purge
regenerable venv/vendor trees, run-3 proxy logs and the simulated
merchants' generated private keys, and to redact run-4 test-secret
literals; the run-4 scripts now require those values as environment
variables).
