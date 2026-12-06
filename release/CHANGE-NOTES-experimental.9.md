# Change notes — v0.1.0-experimental.9 (2026-12-06)

Two corrections to the reference checker (`src/checker.mjs`). Nothing
else in the checker's behaviour changes.

## 1. Times are compared as instants, never as text

Versions up to experimental.8 compared some times as text:

- the verified timestamp receipt time against the signed outcome
  time (`receiptTime < signedTime.at`);
- offer `obtained_at` and consulted `consulted_at` against the
  receipt time when deciding what fell inside a commitment, and
  again when computing an offer's committed level;
- the JWT `exp` expiry against the recorded `valid_until`, and the
  webhook artifact's completion time against the record's stated
  `completed_at`, as string equalities against a normalised `Z`
  spelling.

Text order is not instant order: a receipt written
`2026-11-01T11:30:00+01:00` (10:30 UTC) sorted after an outcome
signed at `2026-11-01T11:05:00Z`, and a commitment experimental.8
could validate or invalidate on the spelling of a time alone.

In experimental.9 every comparison that decides a verdict is made
on parsed instants. A time the checker depends on must state its
zone offset (ISO 8601, `Z` or ±hh:mm, fractional seconds allowed).
A time that is missing, unparseable, or carries no zone offset is
malformed: the check that depends on it fails closed, with a
reason naming the field (for example `offers[].obtained_at`).

One text ordering remains, deliberately: the sort of the consulted
list inside the commitment's canonical bytes still orders by the
concatenated text `source_id + consulted_at`, exactly as in
experimental.8. That sort is a serialisation rule, not a judgment
about time order — the bytes it produces are what an outside party
timestamped and what a receipt was issued over, and re-sorting by
instant would change the digest of any commitment whose times are
written in mixed notations, invalidating receipts already issued.
No verdict reads that order; eligibility is decided on parsed
instants. The code comment at `commitmentCanonicalBytes` states
this.

## 2. Several receipts for one digest: the earliest governs

Versions up to experimental.8 took the **first** verified timestamp
receipt in the auditor's list that matched the commitment digest.
With two receipts for one digest at different times, the
commitment's time — and with it the committed level and every
verdict that depends on the reference time — depended on the order
of the auditor's list.

In experimental.9 the **earliest** verified receipt time (by
instant) governs. A verified receipt proves the digest existed by
its time; where several proofs exist, the commitment's time is the
earliest moment its existence is proven. The reading is the same
however the list is ordered. A matching receipt whose time is
malformed cannot govern; if every matching receipt is malformed,
the commitment's time cannot be established and the check fails
closed.

## Published results: none affected

Everything the paper and preprint report from this checker was
rerun under both checkers before this release was cut: all 31
conformance fixtures and all 11 run records under `runs/` (252
checks: 162 established, 6 contradicted, 84 not_established). The
experimental.9 output is identical to the experimental.8 output on
every unit — same verdicts, same evidence levels, same findings,
same reasons — and every stored `runs/*/checker-output.json` is
still reproduced exactly. The full item-by-item statement is in
`validation/experimental9-rerun.md`; the expectations were written
before the code in `validation/experimental9-expectations.md`.

Seven conformance cases are added (32, 33, 33b, 34, 35, 36a,
36b), pinning the two corrections; case-33b is the twin of
case-33 with every time written in one spelling, and the two
give identical verdicts on every check. The suite is 38/38.
