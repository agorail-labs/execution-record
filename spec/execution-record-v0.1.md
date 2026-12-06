# Execution Record — Draft v0.1 (revised)

Status: experimental draft. Not a standard. Nothing in this document is a
claim of adoption, endorsement, or production readiness by any protocol,
merchant, or standards body.

An execution record is the record a buying agent keeps of one purchase,
structured so that a checker other than the agent can say, for defined
questions, whether the record **establishes** the answer, **does not
establish** it, or **contradicts** it. The design follows one rule learned
from prior work in this organisation: the party being judged cannot vouch
for itself. A record therefore never grades its own evidence (see
"Evidence levels"), and material the agent merely retains on its own
systems counts for no more than the agent's word.

## The record: six parts

One record per purchase. `record_id`, `agent_id` at the top.

### Part 1 — Instruction

| Field | Meaning |
|---|---|
| `text` | The buyer's instruction as given. |
| `constraints.max_total` | Hard limit on total cost: `amount_minor`, `currency`. May be absent; absence is recorded, and the mandate check then cannot be established. |
| `priorities` | The buyer's stated order of priorities, drawn from `total_cost` and `delivery_promise`, applied in order. May be explicitly `null`. A missing order is written down as `null` and is **never defaulted** by the agent or the checker. |
| `issued_at`, `issued_by` | When and by whom the instruction was issued. |

### Part 2 — Search policy and sources consulted

| Field | Meaning |
|---|---|
| `policy.policy_id`, `policy.policy_version` | The identifier and version of the policy whose sources are listed. |
| `policy.sources` | Source identifiers the policy names as to-be-consulted. May be empty. |
| `sources_consulted[]` | One entry per source actually consulted: `source_id`, `consulted_at`, `outcome` — one of `offer_obtained`, `no_offer`, `unreachable`. A source recorded as unreachable counts as consulted: the completeness check tests consultation, not success. |

### Part 3 — Offers

One entry per offer obtained, chosen or not:

| Field | Meaning |
|---|---|
| `offer_id`, `source_id`, `merchant_id` | Identifiers. |
| `item_identity` | The comparable identity of what is offered. Offers are compared **only** when they share an item identity. |
| `total_cost` | `amount_minor`, `currency`, and `components` broken out: `items`, `shipping`, `tax`, `fees`. A component may be zero or included; it may not be omitted. |
| `delivery_promise_days` | The delivery promise, as a number of days — or `null` under the unstated-delivery rule below. |
| `obtained_at` | When the agent obtained the offer. |
| `valid_until` | When the offer stops being valid — or `null` under the unstated-expiry rule below. |

**Unstated values are recorded as `null`, never invented.** Two rules,
both forced by real protocol objects (a UCP checkout names a fulfillment
option, not a day count, and states no expiry):

- **Unstated delivery.** If the offer object states no delivery promise,
  `delivery_promise_days` is `null`. The checker treats an unstated
  promise as worst-case; when neither offer states one, the delivery
  dimension carries no comparison. A verdict that relied on an unstated
  delivery promise **says so in its reason**.
- **Unstated expiry.** If the offer object states no expiry,
  `valid_until` is `null`. An offer with no stated expiry counts as
  valid at the reference time. A verdict that relied on an unstated
  expiry **says so in its reason**.
- **Unstated cost component.** If the offer object states no amount
  for a component of the total — no shipping, tax or fee line — that
  component is recorded as `null`, never as 0. Zero is recorded only
  when the object states it (a line present with amount 0, or a stated
  "free"). The total itself is always as stated; the rule governs only
  the breakdown. (Forced by the AP2 checkout JWT in run 3, which
  states a subtotal and a total and no shipping or tax lines.)
| `attestation` | One of: `{"kind": "none"}`; `{"kind": "merchant_signature", "algorithm", "public_key_pem", "signature_b64"}` — a signature over the offer core (see below); or `{"kind": "protocol_jwt", "jwt"}` — a merchant-signed protocol object whose payload IS the offer (the AP2 checkout JWT): the recorded item, total, currency and expiry must match the signed payload exactly, and the signature must verify under the auditor's trust input. Session identifiers, payloads and other artifacts the agent holds are **not** attestation and raise nothing. |

Beside the offers, the record may carry one `offer_set_commitment`:
`digest_hex`, `lodged_with`, `lodged_at`. The digest is the SHA-256 of the
canonical serialisation of **two things together**: the cores of the
offers obtained at or before the commitment's receipt time, and the Part 2
consultation entries (`source_id`, `consulted_at`, `outcome`) recorded at
or before that time. In the canonical serialisation, offer cores are
ordered by `offer_id`, and consultation entries are ordered by the text
of `source_id` followed by `consulted_at`; this ordering is a
serialisation rule, not a judgment about time order. The commitment covers the consulted list as well as
the offers because a consultation claim — "we tried that source and it was
down", "it returned no offer" — is as easy to fabricate as an offer, and
is worth nothing until it is fixed outside the agent.

**The commitment's time is never taken from the record.** The record's
`lodged_at` is the record's own claim, exactly like its stated decision
time. The time a checker uses is the **verified timestamp receipt time**:
an auditor-supplied input, separate from the record, produced by a
verification step that checks the outside party's token over the digest
(in this reference implementation, `scripts/verify-timestamp.mjs`, which
runs `openssl ts -verify` over the stored RFC 3161 token and the exact
canonical bytes whose SHA-256 is the digest, and emits the receipt only
on `Verification: OK`). The commitment stands only if `lodged_with`
names a party other than the agent, **a verified timestamp receipt for
its digest is supplied**, and the verified receipt time precedes the
signed outcome time (see Part 6 — for the signed-order-webhook form, the
signed webhook timestamp). Without a verified receipt for the digest,
the committed level is unavailable, however plausible the record's
stated `lodged_at` looks. See the limits for why the anchor is the
signed outcome time and not the decision time.

The **offer core** — the fields a merchant signature or an offer-set
digest binds — is exactly: `offer_id`, `source_id`, `merchant_id`,
`item_identity`, `total_cost`, `delivery_promise_days`, `obtained_at`,
`valid_until`.

### Part 4 — Choice

| Field | Meaning |
|---|---|
| `chosen_offer_id` | Must reference a Part 3 entry. |
| `stated_reason` | The reason as recorded at decision time. |
| `decided_at`, `decided_by` | When the agent states it decided, and which agent. **`decided_at` is a stated fact only.** No check and no finding uses it: only the agent knows when it decided, and a backdated decision time must not be able to exclude a better offer. All comparisons use the reference time defined under "The checks". |

There is deliberately no field recording whether a payment is tied to the
chosen source. The checker computes that from the chosen offer's
`source_id` and Part 5.

### Part 5 — Interests and price provenance

| Field | Meaning |
|---|---|
| `payments_from_sources[]` | Any payment or consideration from a merchant or source to the agent or its provider connected to this purchase or to a source's inclusion: `from_source_id`, `amount_or_description`. An empty list is an affirmative statement that there were none. |
| `price_used_buyer_data` | `true`, `false`, or `"unknown"`: whether the chosen price was set using the buyer's data, as stated by the merchant, or `unknown` if the merchant does not say. |

A limit of this record, stated plainly: a payment **omitted** from Part 5
is invisible to the checker. The payments check below is a check that the
record states its payments, not a detection of payments in the world.

### Part 6 — Outcome and retrieval

| Field | Meaning |
|---|---|
| `amount_paid` | The amount actually paid: `amount_minor`, `currency`. |
| `order_ref`, `completed_at` | The resulting order or transaction reference and when it completed. |
| `attestation` | A merchant-signed outcome artifact covering the **outcome core** — exactly `order_ref`, `amount_paid`, `completed_at`. Two forms are accepted: a signature by the merchant of the chosen offer over the outcome core itself, or a business-signed protocol object that covers the same three fields and verifies under the business's key **as resolved by the auditor's trust input** (for UCP: the signed order webhook, whose body is the order and whose signed components include its delivery timestamp — that signed webhook timestamp is the time the checker uses, never the record's stated `completed_at`; the JWK carried in the record is a hint only). The checker relies on the webhook form only when the signature **covers both** the `content-digest` component — the digest is what ties the presented body bytes to the signature — **and** the `webhook-timestamp` component: a signature over a component list omitting either one leaves that header unsigned, and neither the digest nor the timestamp may then be relied on; the artifact is treated as a failed verification (`claimed_signature_failed_verification`). The committed level and the paid-as-quoted check both require an artifact in one of these forms to verify under the trust input: without it, the completion time that anchors the commitment, and the amount paid that is checked against the quote, are only the agent's word. Absent artifact → those checks are not established. Where the artifact carries its own fields (the signed-order-webhook form), those fields must also **agree** with the outcome stated here: an artifact that verifies but records a different order reference, amount or completion time does not support the stated outcome, and the difference is reported as the finding `outcome_differs_from_signed_artifact` — not as a failed signature. |
| `record_location`, `retention_until` | Where the record is retained, and until when, if known. |
| `third_party.retrievable`, `third_party.method` | Whether a third party can retrieve the record later, and by what method. This is a **separate fact** about the record. It is not part of any evidence level and raises none. |

## Evidence levels — computed, never declared

The record contains no evidence-level field, and a checker must not accept
one. The checker computes a level **per offer** from what it can verify:

- **Attested** — the merchant's signature over the offer core verifies
  under a key from the **auditor's trust input**: a mapping from each
  merchant to the keys the auditor resolved from that merchant's own
  published profile or a pinned list, supplied to the checker
  separately from the record. A key carried inside the record is a hint
  only — the record under judgement cannot supply the key that vouches
  for it. A signature that verifies only under a record-carried key
  leaves the offer at asserted and is reported as a finding
  (`signed_by_unrecognised_key`). A claimed signature that verifies
  under neither is also reported as a finding: a false attestation
  claim is evidence about the record, not merely an absence of
  evidence. The same trust rule applies to the Part 6 outcome artifact,
  in both of its forms.
- **Committed** — the offer is inside a commitment (offers and consulted
  list together) that was lodged with a party other than the agent, whose
  **verified timestamp receipt time** precedes the signed outcome time,
  and whose digest recomputes over the recorded offers and consultation
  entries — **and** the merchant-signed outcome artifact in Part 6
  verifies. The receipt is an auditor-supplied input produced by the
  verification step described in Part 3; the record's own stated
  `lodged_at` never counts. The outcome condition is not decoration: the
  commitment is anchored on the signed outcome time, and a completion
  time the merchant has not signed is the agent's word, so without the
  artifact the anchor itself is unproven and the committed level is
  unavailable.
  This is the level that matters most in practice: it fixes the field of
  offers, and what the agent says it tried, before the purchase
  completed, so the agent cannot later edit what it is judged against.
- **Asserted** — everything else, including every artifact held only by
  the agent. Material the agent keeps on its own systems is still the
  agent's word.

## The checks

Six checks, in two kinds, and the checker's output reports the two
kinds **separately**: four **evidence checks** (1 mandate fidelity,
2 best recorded offer, 3 search completeness, 6 paid as quoted), which
turn on evidence a checker can verify, and two **statement checks**
(4 payments stated, 5 price provenance stated), which turn on the
record stating a fact. Each returns `established`, `not_established`,
or `contradicted`, and each reports the evidence it relied on: the
offers it relied on, **with their computed levels**, where it relies
on offers, and in every case the fields it relied on.

A check returns `established` **only** when the evidence it relies on
is at the level that check requires. For the checks that rely on
offers — mandate fidelity, best recorded offer, paid as quoted — that
means every offer relied on is committed or attested: there are no
exemptions for checks whose facts look internal. Search completeness
relies not on offers but on the **consulted list**: it is established
only when that list is inside a valid outside commitment, its verdict
reports the list's standing, and it lists no offers as relied on.
`Contradicted` may be returned at any level, because a record can
contradict itself on its own assertions.

One deliberate exception: checks 4 and 5 (**payments stated**, **price
provenance stated**) rely on the agent's own statement, and return
`established` whenever the statement is present, at any evidence level.
Their content is the agent's own word in both the asserted and the
committed case — committing the offers changes nothing about a
statement the agent makes about itself — so the offer-level cap would
measure the wrong thing there.

1. **Mandate fidelity.** The chosen offer's total is inside the recorded
   limit. No recorded limit → not established.
2. **Best recorded offer.** First, the **reference time**, which must
   be verified: where a valid commitment exists, it is the verified
   timestamp receipt time; otherwise it is the time carried by a
   merchant-signed outcome — for the signed-order-webhook form, the
   **signed webhook timestamp**; for the direct-signature form, the
   completion time inside the signed outcome core. The record's stated
   completion time (Part 6) is **never** the reference time, and neither
   is the agent's stated decision time. **With no verified time, the
   comparison cannot be established**: the verdict is not established,
   its reason says that no verified reference time is available, and
   the output does not use the word "evidenced" for such a record. The comparison set is the recorded offers that share the chosen
   offer's item identity, were obtained at or before the reference time,
   and were still valid at the reference time. Offers expired by the
   reference time, or obtained after it, do not count either way. At
   least one other such offer must exist: a record with one comparable
   offer cannot pass the comparison.
   - With a stated order of priorities, offers are compared in that order
     (lexicographically over the priority list). A recorded offer ranking
     ahead of the chosen one → contradicted.
   - With no stated priorities (`null`): a recorded offer that is at
     least as good on cost **and** delivery and better on one dominates
     the chosen offer and wins under any order of priorities →
     contradicted. Where a recorded offer presents a real trade-off
     (better on one, worse on the other) → not established: the record
     gives no order to decide it by.
3. **Search completeness.** Every source named in the policy (identified
   by `policy_id` and `policy_version`) has a consultation entry. An entry
   recorded as unreachable counts. A named source with no entry of any
   outcome → contradicted. No policy sources named → not established.
   And `established` requires more than entries being present: the
   consulted list, with its outcomes, must be inside the valid outside
   commitment, and the verdict reports the consulted list's standing
   (committed or asserted). An uncommitted consulted list — however
   complete it looks — leaves this check not established, because
   consultation claims are the easiest lines in the record to fake.
4. **Payments stated.** `established` for this check means exactly that
   the record states its payments from sources (an empty list states
   none). It does not mean no payment was omitted — see the limit stated
   in Part 5.
5. **Price provenance stated.** `established` means exactly that the
   record states whether the price was set using the buyer's data
   (`true`, `false`, or `"unknown"` are all statements).
6. **Paid as quoted.** The amount paid (Part 6) equals the chosen offer's
   total cost. Any difference → contradicted. Where a verifying signed
   outcome artifact records a different amount from the one stated, the
   signed evidence governs: the check is contradicted on the artifact's
   amount, and the difference is reported as a finding (see
   `outcome_differs_from_signed_artifact`). And `established` requires
   the merchant-signed outcome artifact to verify: an amount paid that
   only the agent states cannot establish that the buyer paid what was
   quoted. This is the check trading calls the core of execution
   quality: what was quoted is what was paid.

## Reported findings (not verdicts)

Separate from the six verdicts, the checker reports findings. These
are all the findings the checker emits, each with its machine name and
the part of the record it applies to:

| Finding (machine name) | Applies to | Reported when |
|---|---|---|
| `paid_source_chosen_over_equal_or_better_unpaid` | An offer pair (the chosen offer and a comparable offer) | The chosen source paid the agent or its provider, and an equal or better recorded offer (same item, in the comparison set at the reference time, at least as good on cost and delivery) came from a source that paid nothing. |
| `claimed_signature_failed_verification` | An offer, or the outcome | A claimed merchant/business signature does not verify under the auditor's trust input or under the key carried in the record. |
| `signed_by_unrecognised_key` | An offer, or the outcome | A signature verifies, but only under a key carried inside the record. The key is a hint, not evidence: the offer or outcome is treated as asserted/unverified. |
| `outcome_differs_from_signed_artifact` | The outcome | A signed outcome artifact that carries its own fields (the signed-order-webhook form) verifies, but its fields differ from the outcome stated in Part 6. The artifact does not support the stated outcome. |

On the first: whether the chosen source paid is computed from the
chosen offer's source and Part 5; the record carries no flag for it.
The finding is reported for a reviewer. It is not a verdict, and it
does not by itself contradict any check — in particular, where the
offers tie and the payment is stated, best-recorded-offer and
payments-stated can both be established while the finding stands.

On the second: a failed signature is not treated as merely a missing
one. The offer falls to asserted, and the failed claim itself is
reported: it is evidence that the record asserted an attestation that
was not real.

On the fourth: a difference between the stated outcome and the signed
artifact is **not** a failed signature, and is never reported as one —
the artifact's signature may be perfectly genuine while the record's
statement about the outcome is wrong. Where the artifact's amount
differs from the stated amount paid, the signed evidence governs the
paid-as-quoted check.

## What this draft does not do

- **The decision time is the agent's own, and that gap remains.** The
  rule that matters — the field of offers must be fixed *before the
  choice* — cannot be anchored on `decided_at`, because only the agent
  knows when it decided and the timestamp is its own assertion. The
  checker therefore anchors the commitment differently: the **verified
  timestamp receipt time** must precede the **signed outcome time**
  (Part 6; for the signed-order-webhook form, the signed webhook
  timestamp). What that proves is narrower than
  the rule wants: the offer set and consulted list were fixed, outside
  the agent, before the purchase completed. It does not prove they were
  fixed before the agent actually decided. An agent that decided early,
  then committed a favourable field before paying, is indistinguishable
  in this record from one that committed first and decided after. Closing
  that gap needs a timestamp for the decision from a party other than the
  agent, which no current protocol object supplies.
- It does not show that the recorded offers were all the offers the agent
  saw, only that the committed or attested set is the set judged.
- **Comparison needs the same item.** Offers are compared only when they
  share an item identity. A cheaper offer for a different item is not
  evidence about this purchase, and this draft defines no cross-item
  equivalence.
- **Only cost and delivery are compared.** The priority order, the
  dominance test and the finding all run over total cost and the delivery
  promise, because those are what offers in current protocols reliably
  state. Quality, returns terms, merchant reliability and everything
  else a buyer might care about are outside the comparison, however much
  they mattered to the choice.
- **The only hard limit is a maximum total.** Mandate fidelity tests one
  constraint. Delivery deadlines, excluded merchants and other
  instruction constraints are recorded in Part 1 but no check tests them
  in this draft.
- **No legal duty exists.** Nothing in this draft creates, or claims to
  satisfy, a legal duty of best execution or anything else. Best
  execution is a defined term in financial regulation; what is defined
  here is a record and a set of checks that borrow its shape. A record
  that passes every check has passed these checks, and nothing in law
  follows from that.
- **Verification needs the merchant's key as it stood at signing time.**
  The trust rule moves the key problem to the auditor: the auditor must
  hold the merchant's key *as it stood when the artifact was signed*. A
  business that rotates its keys — or generates a fresh one at each
  start, as the UCP reference server does for webhook signing — makes
  older artifacts unverifiable against its currently published profile.
  This draft defines no key-history or key-archival mechanism; an
  auditor who cannot obtain the signing-time key must treat the
  artifact as unverified.
- It cannot detect a payment omitted from Part 5.
- It defines no transport, no registry, and no lodging protocol; the
  commitment and the merchant signature are interfaces. In the
  conformance **examples** accompanying this draft, every outside party
  and every signature is simulated; that statement applies to the
  examples only — the real-object runs reported with this
  implementation (runs/RESULTS.md) used the protocols' actual
  reference objects, a real timestamp authority, and keys generated by
  the reference software itself.
