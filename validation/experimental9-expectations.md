# experimental.9 — expectations, written before the code change

Date: 2026-12-06. Base: v0.1.0-experimental.8 (public main
`591d3939962cfd8aab92fa6e08fe3336fd27db3b`).

## The change, stated in advance

1. Every time comparison in `src/checker.mjs` is made on parsed instants.
   No comparison of times as text remains, including the two text
   equalities (JWT `exp` against `valid_until`; webhook artifact
   `completed_at` against the record's stated `completed_at`).
2. A time that is missing, unparseable, or carries no zone offset is
   malformed. The check that depends on it fails closed, with a reason
   naming the field. (Times the checker never uses as anchors — the
   record's stated `lodged_at`, the agent's stated `decided_at` — are
   not the checker's evidence and are not gated; they are never
   compared.)
3. Receipts: where more than one verified receipt matches a commitment
   digest, the **earliest** receipt time (by instant) governs. Rule and
   reason are stated in the checker comment at `verifiedTimestampReceipt`
   and in the change notes. The result must not depend on the order of
   the receipts list.

## Preservation expectation (published results)

Baseline taken before the change, with the experimental.8 checker:

- 42 units rerun (31 conformance examples + 11 run records under
  `runs/`), 252 checks in total: 162 established, 6 contradicted,
  84 not_established.
- Every stored `runs/*/checker-output.json` is reproduced exactly by
  the experimental.8 checker (semantic JSON equality): 11/11.
- Suite: 31/31 (`node --test test/*.mjs`).

Expectation: after the change, every one of the 42 units produces
output identical to the experimental.8 output, item by item — same
verdicts, same levels, same findings, same reasons. All existing
fixture times are well-formed `Z` times, and every existing fixture
carries at most one receipt per digest, so neither correction should
touch them. If any unit differs, stop and report before anything
else; do not adjust anything to make it match.

## New cases, with the verdicts expected before the code exists

All six checks in the order: mandate_fidelity, best_recorded_offer,
search_completeness, payments_stated, price_provenance_stated,
paid_as_quoted.

- `case-32-receipt-time-written-with-offset` — case-01 with the
  receipt time written `2026-11-01T11:30:00+01:00`, the same instant
  as case-01's `2026-11-01T10:30:00Z`, earlier than the signed
  outcome time `2026-11-01T11:05:00Z`. Under experimental.8 the text
  comparison `receiptTime < signedTime.at` is false for these
  spellings and the commitment is invalid. Expected under .9:
  identical to case-01 — all six checks established, no finding.
- `case-33-same-instant-two-spellings` — case-21 with the same
  instants written differently: offers' `obtained_at` and the
  consulted entries at `+02:00`, `valid_until` with fractional
  seconds (`...T17:00:00.000Z`), the receipt at `+01:00`, and the
  record's stated outcome `completed_at` at `+01:00` against the
  webhook artifact's normalised `Z` form; the commitment digest is
  recomputed over the respelled cores. Expected under .9: identical
  to case-21 — mandate_fidelity, best_recorded_offer,
  search_completeness and paid_as_quoted not_established;
  payments_stated and price_provenance_stated established; a finding
  is expected (signed_by_unrecognised_key, outcome), and
  `outcome_differs_from_signed_artifact` must NOT fire.
- `case-34-time-with-no-offset` — case-01 with offer o2's
  `obtained_at` written `2026-11-01T10:00:00` (no offset), digest
  recomputed. Expected under .9: the commitment check fails closed
  naming `offers[].obtained_at`; levels fall to asserted;
  mandate_fidelity, best_recorded_offer, search_completeness and
  paid_as_quoted not_established; payments_stated and
  price_provenance_stated established; no finding.
- `case-35-missing-time` — case-01 with offer o2's `obtained_at`
  absent (null), digest recomputed. Expected under .9: the same
  verdicts as case-34, with the reason naming `offers[].obtained_at`
  as missing.
- `case-36a-two-receipts-earliest-first` and
  `case-36b-two-receipts-earliest-last` — case-01 with two verified
  receipts for the commitment digest: `2026-11-01T09:55:00Z` (before
  every offer was obtained) and case-01's `2026-11-01T10:30:00Z`, in
  the two orders. Under the earliest-governs rule the commitment's
  time is 09:55 in both orders; no offer was obtained by then, so
  the digest does not recompute over the eligible set and the
  commitment is invalid. Expected under .9, identical for both
  orders: mandate_fidelity, best_recorded_offer,
  search_completeness and paid_as_quoted not_established;
  payments_stated and price_provenance_stated established; no
  finding. (Under experimental.8 the first receipt governed, so the
  two orders gave different results — that is the defect this case
  pair pins.)

## Suite expectation

37/37 after the change: the 31 existing example folders plus six new
ones (case-32, case-33, case-34, case-35, case-36a, case-36b).

---

## Addendum (2026-12-06, later the same day): the twin of case-33

Two adjustments were directed after the first experimental.9 build,
and this addendum records the second one's expectations before its
fixture is built:

1. The consulted-list sort inside the commitment's canonical bytes
   is restored to exactly the experimental.8 form (concatenated
   text `source_id + consulted_at`), with a code comment stating
   why: it is a serialisation rule, not a judgment about time
   order, and changing it would change the digest of a record whose
   times are written in mixed notations. Expectation: for every
   example and run record, the commitment digest computed by this
   build is identical to the digest computed by experimental.8.

2. `case-33b-same-instant-one-spelling` — the twin of case-33: the
   same record, with every checker-used time written in one
   spelling (the plain `Z` form throughout: `obtained_at` and
   `consulted_at` at `2026-11-01T10:00:00Z`, `valid_until` at
   `2026-11-01T17:00:00Z`, the receipt at `2026-11-01T10:30:00Z`,
   the stated outcome `completed_at` at `2026-11-01T11:05:00Z`),
   and the commitment digest recomputed over those cores.
   Expected verdicts — identical to case-33 on every check:
   mandate_fidelity not_established, best_recorded_offer
   not_established, search_completeness not_established,
   payments_stated established, price_provenance_stated
   established, paid_as_quoted not_established; a finding is
   expected (`signed_by_unrecognised_key`, outcome) and
   `outcome_differs_from_signed_artifact` must not fire.
   Why: every instant in the two records is the same instant; the
   two records differ only in how those instants are written.
   Every comparison the checker makes is on parsed instants, so
   no verdict, level, or finding can differ between them. If any
   check differs, stop and report.

   Suite expectation after the addendum: 38/38.
