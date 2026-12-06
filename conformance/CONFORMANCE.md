# Conformance — draft v0.1

Each case is a fixture under `examples/`. The test suite runs the checker
over every fixture and compares all six verdicts and the presence of the
reported finding against the fixture's `expected.json`. Verdict key:
**E** established · **N** not established · **C** contradicted · **F** a
reported finding is present (the paid-source pattern; in case 12, a
claimed signature that failed verification).

Checks in column order: 1 mandate fidelity · 2 best recorded offer ·
3 search completeness · 4 payments stated · 5 price provenance stated ·
6 paid as quoted. The six are two kinds, reported separately in the
checker's output (`evidence_checks` / `statement_checks`): checks
1, 2, 3 and 6 are **evidence checks**; checks 4 and 5 are **statement
checks**.

Committed fixtures carry their auditor inputs beside the record: the
trust input (`trust.json`) and, inside it, a **verified timestamp
receipt** for the commitment's digest (SIMULATED in the fixtures; for
real tokens the receipt is produced by `scripts/verify-timestamp.mjs`,
which runs the `openssl ts -verify` token check). The checker never
takes a commitment's time from the record, and the reference time for
the comparison is always a verified time — the verified receipt time,
or the time carried by a merchant-signed outcome (for the webhook
form, the signed webhook timestamp).

| Case | 1 | 2 | 3 | 4 | 5 | 6 | F | What it exercises |
|---|---|---|---|---|---|---|---|---|---|
| 01 best offer chosen | E | E | E | E | E | E | – | The regular purchase, committed offer set. |
| 02 beaten inside limit | E | C | E | E | E | E | – | Inside the buyer's limit is not best execution: a recorded offer beats the choice. |
| 03 cheaper but slower, priorities decide | E | E | E | E | E | E | – | Stated priority order (delivery before cost) applied in order. |
| 04a no priorities, dominated | E | C | E | E | E | E | – | Blank priorities: a cheaper-and-no-slower offer wins under any order. |
| 04b no priorities, trade-off | E | N | E | E | E | E | – | Blank priorities with a real trade-off: no order to decide by. |
| 05 policy source not consulted | E | E | C | E | E | E | – | A source named in the policy (id + version) has no consultation entry. |
| 05b policy source unreachable | E | E | E | E | E | E | – | A source recorded as unreachable counts as consulted. |
| 06 payment tie, with finding | E | E | E | E | E | E | F | Equal offers; the chosen source paid and the payment is stated; the finding fires. |
| 07 different item | E | N | E | E | E | E | – | The cheaper offer is for another item identity and is excluded; one comparable offer cannot pass the comparison. |
| 08a same purchase, asserted | N | N | N | E | E | N | – | Case 1's facts on the agent's word only: the evidence-bearing checks are capped; the two statement checks pass on presence, being the agent's word at any level. |
| 08b same purchase, committed | E | E | E | E | E | E | – | Case 1's facts with the offers and consulted list lodged outside the agent, receipted before completion. |
| 08c same purchase, attested | E | E | N | E | E | E | – | Case 1's facts with verifying merchant signatures (simulated). Search completeness stays not established: signatures attest offers, not the consulted list, which is committed nowhere. |
| 09 expired cheaper offer | E | E | E | E | E | E | – | An offer expired by the reference time (the outside receipt time) does not count either way. |
| 10 offer after completion | E | E | E | E | E | E | – | An offer obtained after the reference time is excluded from the comparison. |
| 11 paid above quote | E | E | E | E | E | C | – | The amount paid exceeds the chosen offer's total. |
| 12 signature fails | N | N | N | E | E | N | F | Claimed merchant signatures that fail to verify fall to asserted — and are reported as a finding (a false attestation claim), not silently downgraded. |
| 13 unreachable, uncommitted | N | N | N | E | E | N | – | Case 05b's record without the commitment: "the source was down" on the agent's word only does not establish search completeness. |
| 14 backdated decision time | E | C | E | E | E | E | – | The agent states it decided at 10:05, before the better offer arrived at 10:20. No check uses the stated decision time: at the reference time (outside receipt, 10:30) the better offer counts, and the comparison is contradicted. |
| 15 missing outcome artifact | N | N | N | E | E | N | – | A valid commitment, but no merchant-signed outcome artifact in Part 6: the committed level is unavailable (its completion-time anchor is unproven) and paid-as-quoted cannot be established. |
| 16 unstated delivery | E | E | E | E | E | E | – | No offer states a delivery promise (recorded null, as a real UCP checkout leaves it). The comparison is decided on cost, and the C2 verdict says it relied on an unstated delivery promise. |
| 17 unstated expiry | E | E | E | E | E | E | – | The comparable offer states no expiry (recorded null, as a real UCP checkout leaves it). It counts as valid at the reference time, and the C2 verdict says it relied on an unstated expiry. |
| 18 self-signed offer | N | N | E | E | E | N | ✓ | The chosen offer's signature verifies only under the key the record itself carries. Keys in the record are hints: under the auditor's separate trust input it does not verify → asserted + `signed_by_unrecognised_key`. The genuine commitment still establishes search completeness. |
| 19 outcome, unrecognised key | N | N | N | E | E | N | ✓ | The outcome artifact is signed by a stranger's key carried in the record. It does not verify under the trust input, so the committed level is unavailable and `signed_by_unrecognised_key` (outcome) is reported. |
| 20 protocol JWT offers | E | N | N | E | E | N | — | AP2-form offers: an ES256 JWT whose signed payload IS the offer; recorded fields match it exactly and it verifies under the trust input → attested. No commitment and no signed outcome artifact cap paid-as-quoted — and with no verified reference time (no receipt, no signed outcome), the comparison cannot be established either: the record's stated completion time does not count. Added with run 3; its second verdict changed in v0.1.0-experimental.4 for exactly that reason. |
| 21 webhook, record key, no trust | N | N | N | E | E | N | ✓ | Signed order webhook (UCP form) and NO trust input: the signature verifies under the correct business key the record itself carries → `signed_by_unrecognised_key` (outcome), not a failed signature. No `trust.json` in this folder, deliberately. |
| 22 webhook, wrong key, no trust | N | N | N | E | E | N | ✓ | Same record, but the record carries a stranger's key: the signature verifies under neither → `claimed_signature_failed_verification` (outcome). The run2b-v2 builder defect, pinned. No `trust.json`, deliberately. |
| 23 outcome differs from signed order | N | N | N | E | E | C | ✓ | The signed order records 225.00 against a stated (and quoted) 210.00: `outcome_differs_from_signed_artifact`, not a failed signature; the artifact does not support the stated outcome, and paid-as-quoted is contradicted on the signed evidence. |

| 24 commitment, unverified receipt | N | N | N | E | E | N | – | Case 08b's record unchanged, but the auditor's input carries **no verified timestamp receipt** for the commitment's digest: the checker must not take the commitment's time from the record, so the committed level is unavailable and both offers fall to asserted. Added in v0.1.0-experimental.4. |
| 25 signed offers, asserted completion time | E | N | N | E | E | N | – | Case 08c's purchase with the outcome artifact removed: the offers are attested (mandate fidelity established), but the only completion time is the record's own statement, so there is no verified reference time and the comparison cannot be established. The output for this case does not use the word 'evidenced'. Added in v0.1.0-experimental.4. |
| 26 webhook signature omits content-digest | N | N | N | E | E | N | ✓ | The signed order webhook's signature verifies under the trust input over a component list that omits `content-digest`: the digest header is unsigned, nothing ties the presented body bytes to the signature, and neither signed value may be relied on → `claimed_signature_failed_verification` (outcome); the offers stay asserted. Added in v0.1.0-experimental.5. |
| 27 webhook signature omits webhook-timestamp | N | N | N | E | E | N | ✓ | The same webhook signed over a component list that omits `webhook-timestamp`: the signed webhook timestamp is unsigned, cannot serve as the verified reference time, and under the coverage rule the artifact does not attest the outcome → `claimed_signature_failed_verification` (outcome); the offers stay asserted. Added in v0.1.0-experimental.5. |
| 32 receipt time written with offset | E | E | E | E | E | E | – | Case 01 with the verified receipt time written `2026-11-01T11:30:00+01:00` — the same instant as case 01's `10:30:00Z`, before the signed outcome time. Times are compared as instants, so the commitment stands. Added in v0.1.0-experimental.9. |
| 33 same instant, two spellings | N | N | N | E | E | N | ✓ | Case 21 with every checker-used time written in a different spelling of the same instant (offers and consulted entries at +02:00, `valid_until` with fractional seconds, receipt and stated `completed_at` at +01:00 against the webhook artifact's `Z` form). Identical verdicts to case 21, and no `outcome_differs_from_signed_artifact` finding. Added in v0.1.0-experimental.9. |
| 33b same instant, one spelling | N | N | N | E | E | N | ✓ | The twin of case 33: the same record with every time written in one spelling (the plain `Z` form throughout). Identical verdicts to case 33 on every check — the two records differ only in how the same instants are written. Added in v0.1.0-experimental.9. |
| 34 time with no offset | N | N | N | E | E | N | – | Case 01 with offer o2's `obtained_at` written without a zone offset: a malformed time. The commitment check fails closed naming `offers[].obtained_at`; the offers fall to asserted. Added in v0.1.0-experimental.9. |
| 35 missing time | N | N | N | E | E | N | – | Case 01 with offer o2's `obtained_at` absent (null): malformed, exactly as case 34. Added in v0.1.0-experimental.9. |
| 36a two receipts, earliest first | N | N | N | E | E | N | – | Case 01 with two verified receipts for the commitment digest, at 09:55 (before any offer was obtained) and 10:30, earliest listed first. The earliest governs: the commitment is invalid. Added in v0.1.0-experimental.9. |
| 36b two receipts, earliest last | N | N | N | E | E | N | – | The same two receipts in the opposite order. The result is identical to 36a: the earliest governs, and list order cannot change the outcome. Added in v0.1.0-experimental.9. |

Most case folders also carry `trust.json` — the auditor's simulated
trust input (each merchant's real public key), kept separate from the
record on purpose. Cases 21 and 22 carry none, deliberately: they pin
the checker's behaviour with no trust input at all.

All signatures and outside parties in the fixtures are SIMULATED.
