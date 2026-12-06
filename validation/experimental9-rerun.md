# experimental.9 — published-results rerun, item by item

Date: 2026-12-06. Method: every unit the paper and preprint report
from this checker was run under the experimental.8 checker and under
the experimental.9 checker, with identical inputs (each example's
`record.json` + `trust.json`; each run's `record.json` + `trust.json`
with `verified-receipts.json` merged exactly as `src/cli.mjs` merges
it). Outputs compared as parsed JSON, field by field (verdicts,
evidence levels, findings, reasons).

## Baseline check (experimental.8 against the stored outputs)

Every stored `runs/*/checker-output.json` is reproduced exactly by
the experimental.8 checker: 11/11. The stored outputs are the
published results; the baseline is sound.

## Units

Conformance fixtures (31): case-01, case-02, case-03, case-04a,
case-04b, case-05, case-05b, case-06, case-07, case-08a, case-08b,
case-08c, case-09, case-10, case-11, case-12, case-13, case-14,
case-15, case-16, case-17, case-18, case-19, case-20, case-21,
case-22, case-23, case-24, case-25, case-26, case-27.

Run records (11): runs/run1, runs/run1-v2, runs/run2, runs/run2-v2,
runs/run2b, runs/run2b-v2, runs/run2b-v3, runs/run3/rep1,
runs/run3/rep2, runs/run3/rep3, runs/run4.

## Result

- Units compared: 42. Units whose output differs between
  experimental.8 and experimental.9: **0**.
- Checks compared: 252. Verdict counts, identical under both
  checkers: 162 established, 6 contradicted, 84 not_established.
- Stored `checker-output.json` files still reproduced exactly by
  the experimental.9 checker: 11/11. No stored output was
  regenerated; none needed to be.
- Suite: experimental.8, 31/31 on the 31 released fixtures;
  experimental.9, 38/38 including the seven new cases (32, 33,
  33b, 34, 35, 36a, 36b), whose outputs match the expectations
  written in `validation/experimental9-expectations.md` before
  the code change (case-33b's in the addendum to that file).
- The two receipts-order cases (36a, 36b) produce byte-identical
  checker output to each other under experimental.9. Under
  experimental.8 they disagreed (36a: commitment invalid; 36b: all
  evidence checks established) — the defect the pair pins.
- Counts stated in `runs/RESULTS.md` and
  `conformance/CONFORMANCE.md` are counts of these same units and
  verdicts; since no unit's output changed, no stated count
  changes.

Conclusion: no published result is affected by either correction.

## Addendum (2026-12-06, later the same day)

Two adjustments were directed and made after the rerun above:

1. **The consulted-list sort in the commitment's canonical bytes
   was restored to exactly the experimental.8 form** (concatenated
   text `source_id + consulted_at`). An intermediate build had
   re-sorted by parsed instant; that is withdrawn. The sort is a
   serialisation rule, not a judgment about time order, and the
   code comment at `commitmentCanonicalBytes` now says so.
   Confirmation: the commitment digest was computed for every
   example and run record under both experimental.8 and this
   build — **49 of 49 identical** (38 examples, 11 run records),
   no exceptions.
2. **Case-33b was added**, the twin of case-33 with every time
   written in one spelling. The two cases' full checker outputs
   are identical — same verdicts on all six checks (mandate
   fidelity, best recorded offer, search completeness and paid
   as quoted not established; payments stated and price
   provenance stated established), same single finding
   (`signed_by_unrecognised_key`), and no
   `outcome_differs_from_signed_artifact` finding in either.
   The twin's recomputed commitment digest is
   `31b062508fe4270252320001762aa6cb843d442137b59106eedc02017ccc59e7`,
   the original case-21 digest, as the one-spelling cores are
   case-21's own.

After both adjustments the preservation comparison was rerun in
full: the 42 published units still differ from experimental.8 in
**0** cases, and the suite stands at 38/38.
