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
| `cases/supersession/` | The supersession control below as an execution record: Business-signed €400 (earlier, retained) and €480 (later), display €400, session total €480. Added 2026-12-31. |
| `controls/supersession/` | The supersession control requested by Rouiada Abbas: VRP-form signed quotes for €400 and €480, display observation, sessions, six evaluated variants, separated conclusions. `make_control.mjs` (generator), `control.json` (frozen material), `analyze.mjs` (verifier + evaluator), `results-control.txt` (frozen output), `make_record_case.mjs` (builds `cases/supersession/`). Added 2026-12-31. |
| `verify_independent.mjs` | Independent re-implementation of the worked example's comparison (from its published field table), verifying each compact JWS under VRP's own EdDSA rules. Reads the upstream `cases.json` as data. |
| `validate_sessions.py` | Portable (no machine-specific paths; all inputs are arguments). Validates the 16 sessions against the pinned UCP base booking schema AND, when the example's extension schema is supplied, against the composed booking + `vrp_offer` extension definition, plus negative controls. |
| `results-16cases.txt` / `results-schema.txt` / `results-composed.txt` | Frozen expected outputs of the scripts above (`results-composed.txt` added 2026-12-31: base + composed runs). |
| `run.mjs` | Deterministic runner for the four execution-record cases (below). |

## Results (frozen)

- Worked example: **16/16 cases agree** with the file's expected outcomes,
  byte-identical difference lists; 2/2 clock probes give
  `no_comparison / clock_unreadable`.
- Schema: **16/16 sessions valid** under the pinned base booking schema;
  the negative control is refused. **Update (2026-12-31):** the portable
  validator also runs the example's composed definition (base schema +
  `vrp_offer` extension): **16/16 valid** there too, the no-`totals`
  control is refused under both, and a malformed `vrp_offer.jws` is
  refused under the composed definition while the base schema alone
  accepts it (`additionalProperties: true`) — so the carried-offer case
  now receives the stronger check the Dec 28 run lacked. See
  `results-composed.txt`.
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

## Supersession control (added 2026-12-31, requested by Rouiada Abbas)

The control Rouiada Abbas requested on Discussion #812: the Business
signs a quote for **€400** and that quote is retained; the Business
subsequently signs a separate quote for **€480**; the guest-facing
display remains **€400**; the booking session carries **€480**. All
times are explicit (quote issuance 12:00 / 12:03, display observed
12:01 and still displayed at the 12:05 session, evaluation 12:06, all
2026-06-02), as are validity windows (600 s each, inside the 900 s
maximum), provenance (both quotes Business-signed under the control's
synthetic test key; the display unattributed), and the supersession
evidence available in each variant. Six variants separate the controls:
earlier quote still valid (base); earlier quote expired before the
session; overlapping validity; explicit supersession; no supersession
relationship; session bound to the earlier quote; session bound to the
later quote; and no evidence of guest acceptance (read across all
variants). Separated conclusions, per variant, are frozen in
`controls/supersession/results-control.txt`. The headline result:

- **Displayed:** €400, unattributed, in every variant.
- **Business signed:** €400 at 12:00 and €480 at 12:03 — two distinct
  signed objects (different bytes, digests, and offer ids).
- **Commitment applicable at session time:** in the base variant,
  **both** quotes remain applicable — neither signature displaces the
  other. Where the earlier quote's own window had ended, only the
  later quote applies, by **expiry, not supersession**. Only the
  explicit-supersession variant displaces the earlier quote, and there
  the displacement is carried by an explicit `supersedes` reference —
  an experimental member supplied as control evidence; **VRP v0.1
  defines no such field**. **A later signature alone does not establish
  supersession in any variant.**
- **Session carried / simulated paid:** €480 where the session binds
  the later quote, €400 where it binds the earlier one (simulated only;
  no booking was made and no payment moved).
- **Guest acceptance:** evidenced by nothing in any variant — every
  session is `requires_escalation` to the host's own site.
- **Indeterminate:** which still-valid quote the Business would honour
  for a guest who saw the €400 display; whether the display derived
  from the signed €400 quote (it carries no attestation either way);
  acceptance and final contractual terms.

As an execution record (`cases/supersession/`), the checker returns
mandate_fidelity **established** and paid_as_quoted **established**
(for the later €480), and best_recorded_offer **contradicted** — here
the contradicting offer is the retained, fully Business-signed €400
quote itself, which ranks ahead of the chosen €480 under the recorded
total-cost priority. The checker has no supersession relation to
consult; it ranks what was recorded. Reported as observed, not tuned.

Attribution note: Rouiada Abbas compared the Dec 28 outputs against
her case file; she has **not** reported independently executing this
implementation, and nothing here should be read as her verification of
it, or as UCP endorsement or adoption of VRP.

## Reproduce

From a clean checkout of this repository (Node ≥ 18, Python 3 with
`jsonschema` and `referencing` for the schema step):

```sh
node interop/vrp-ucp-812/run.mjs                       # four execution-record cases
node interop/vrp-ucp-812/controls/supersession/analyze.mjs   # supersession control

# Upstream inputs (linked, not redistributed; check out the pinned commits):
#   vrp-spec @ 30781b39bcd358d046cda89e04aa36efa64e22a2  (examples/ucp-lodging/cases.json,
#                                                          examples/ucp-lodging/offer-in-booking.schema.json)
#   ucp      @ 7358f35d075dcd28e4a4898d528c2897965160bf  (source/schemas/)
node interop/vrp-ucp-812/verify_independent.mjs <vrp-spec>/examples/ucp-lodging/cases.json
python3 interop/vrp-ucp-812/validate_sessions.py \
    --cases <vrp-spec>/examples/ucp-lodging/cases.json \
    --schemas <ucp>/source/schemas \
    --extension <vrp-spec>/examples/ucp-lodging/offer-in-booking.schema.json
```

Four things are kept separate throughout, because the case separates
them: (1) verification of the original VRP compact JWSs under VRP's own
rules (`verify_independent.mjs`, and `analyze.mjs` for the control
quotes); (2) the synthetic offer-core representation this repository's
checker can grade (the checker is ES256-only for protocol JWTs, so VRP
EdDSA offers are carried as signed offer cores — see Limitations);
(3) UCP schema validation, base and composed (`validate_sessions.py`);
(4) historical-evidence evaluation by the execution-record checker
(`run.mjs`). A pass in one says nothing by itself about the others.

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
   supersedes link between offers. The supersession control's
   explicit-supersession variant therefore uses an experimental member
   supplied as control evidence only; it is not a VRP v0.1 field and
   nothing here proposes it as one.
5. Buyer acceptance is established by **nothing** in the example or this
   fixture: issued terms, governing session terms, and acceptance are
   three separate facts, and only the first two are evidenced here.

Discussion: https://github.com/Universal-Commerce-Protocol/ucp/discussions/812
