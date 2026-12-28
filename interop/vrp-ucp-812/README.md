# Interoperability fixture — Vacation Rental Protocol × UCP Discussion #812

Prepared by **Arjun Garg (Agorail Labs)**, 2026-12-28. Additive fixture; it
changes no existing case, schema, or checker behaviour.

## What this is

An independent, offline, fully synthetic interoperability exercise between:

- the **Vacation Rental Protocol (VRP) v0.1** worked example *"A signed stay
  offer in a UCP lodging booking"* by **Rouiada Abbas** (author and lead
  maintainer of the Vacation Rental Protocol; HemmaBo), published 2026-12-27
  at https://vacationrentalprotocol.com/docs/interop/ucp-lodging-booking —
  informative only, by its own status line not part of UCP and not reviewed
  or adopted by it; and
- this repository's execution-record checker.

Upstream material is **linked, not redistributed**: the VRP specification
repository (https://github.com/vacationrentalprotocol/vrp-spec) is CC0-1.0
for its specification text (see its `LICENSE` / `LICENSE-CODE` split), and
its 16-case file is pinned at commit
`30781b39bcd358d046cda89e04aa36efa64e22a2`
(`examples/ucp-lodging/cases.json`). The UCP booking schema is pinned to
Universal-Commerce-Protocol/ucp commit
`7358f35d075dcd28e4a4898d528c2897965160bf` (2026-12-22),
`schemas/lodging/booking.json`. This fixture's own files are Apache-2.0
under this repository's licence. All keys, parties and timestamps in the
execution-record cases are synthetic test material.

## Contents

| Path | Contents |
|---|---|
| `cases/main/` | The original #812 case as an execution record: Business-signed offer €480 (attested), third-party display €400 (no attestation), booking-session total €480. `record.json`, `trust.json`, frozen `checker-output.json`. |
| `cases/successor/` | Negative/continuity control: a second signed offer at €500 issued after the €480 original, chosen and completed at €500. |
| `cases/substitution/` | Negative control: the €480 offer's total rewritten to €500 under the original signature. |
| `verify_independent.mjs` | Independent re-implementation of the worked example's comparison (from its published field table), verifying each compact JWS under VRP's own EdDSA rules. Reads the upstream `cases.json` as data. |
| `validate_sessions.py` | Validates the 16 sessions against the pinned UCP base booking schema, plus a negative control (session without `totals` is refused). |
| `results-16cases.txt` / `results-schema.txt` | Frozen expected outputs of the two scripts above. |
| `run.mjs` | Deterministic runner for the three execution-record cases (below). |

## Results (frozen)

- Worked example: **16/16 cases agree** with the file's expected outcomes,
  byte-identical difference lists; 2/2 clock probes give
  `no_comparison / clock_unreadable`.
- Schema: **16/16 sessions valid** under the pinned base booking schema;
  the negative control is refused. (Base schema only — not the example's
  composed extension definition; see Limitations.)
- Main case verdicts: mandate_fidelity **established**;
  best_recorded_offer **contradicted** (the checker ranks every recorded
  offer, including the unattributed €400 display, which is recorded at
  committed level because the offer-set commitment covers it — "committed"
  means only that the agent verifiably recorded seeing it, not that any
  Business stands behind it); search_completeness, payments_stated,
  price_provenance_stated **established**; paid_as_quoted **established**
  in the narrow sense "session total = signed total" (no booking is made
  and no payment moves in the example; the session is
  `requires_escalation`).
- Successor: paid_as_quoted established *for the successor*; the two
  signed objects are distinct in every binding respect.
- Substitution: the rewritten offer drops to asserted, the checker reports
  `claimed_signature_failed_verification`, paid_as_quoted is contradicted.

## Reproduce

```sh
node interop/vrp-ucp-812/run.mjs          # three execution-record cases
node interop/vrp-ucp-812/verify_independent.mjs <path-to-vrp-cases.json>
python3 interop/vrp-ucp-812/validate_sessions.py   # needs the pinned UCP schemas; see script header
```

## Limitations

1. Cancellation/refund terms are compared **nowhere**: the worked
   example's table lists `rules.refund_schedule` vs UCP `policies` as
   "Not compared", and the synthetic signed payloads carry no refund
   schedule — yet the original #812 case turns partly on them.
2. The execution-record checker's protocol-JWT form is ES256-only, so the
   VRP EdDSA JWS cannot be carried natively in a record; the main case
   signs the offer core with a synthetic test key, and the VRP signature
   itself is verified separately by `verify_independent.mjs`.
3. Verification is at a fixed time with the test key still published.
   Under VRP Core §3.1, once a domain removes a key, offers signed with
   it no longer verify (no historical-valid exemption).
4. A `differs` outcome never identifies who changed what: VRP v0.1 has no
   supersedes link between offers.
5. Buyer acceptance is established by **nothing** in the example or this
   fixture: issued terms, governing session terms, and acceptance are
   three separate facts, and only the first two are evidenced here.

Discussion: https://github.com/Universal-Commerce-Protocol/ucp/discussions/812
