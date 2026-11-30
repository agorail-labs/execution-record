# Execution records from real protocol objects — three runs

29 Nov 2026. No model calls, no spend, nothing published. Isolation as
in the enforcement study: installs hash-audited (below), no credentials
on the machine, and every scenario run inside `unshare -rn` — a fresh
network namespace with loopback only (verified before the runs:
loopback HTTP 200, external HTTPS unreachable).

**Versions beside these results: the protocol audit behind this work
read UCP 2026-08-25; the tested server implements UCP 2026-04-08**
(per its own README and the discovery profile it serves). Where a
result below turns on a UCP capability, both versions are named with
it, and the two must not be conflated: a capability specified in
2026-08-25 is not thereby present in a server implementing 2026-04-08.

## Installs (hash-audited, pinned)

| Component | Source | Pin |
|---|---|---|
| UCP samples (merchant server) | github.com/Universal-Commerce-Protocol/samples | commit 3a104e5ec8a6002a158e09add27f17ae417845e4 (2026-11-24) |
| UCP Python SDK (reference only) | github.com/Universal-Commerce-Protocol/python-sdk | commit e6f71cba57c323ae880b73da19fd4accd2eb56f1 (2026-11-26) |
| AP2 samples | github.com/google-agentic-commerce/AP2 | commit e1ea56db72a6385bce3e5c1112b3a56ce60acb43 (2026-04-29) |
| Python packages for the UCP server | PyPI, downloaded to a local wheelhouse first | 62 archives, SHA-256 manifest in `INSTALL-HASHES.sha256`; installed with `--no-index` from that wheelhouse only |

The server is the samples' transitional Python/FastAPI flower shop,
targeting UCP specification version **2026-04-08** (per its own README
and the discovery profile it serves). No reference software was patched:
the only changes between the two merchants are data — merchant B's
`products.csv` prices `bouquet_roses` at 3000 instead of 3500.

The scripted buyer (`buyer.py`, plain REST, the minimal flow the
server's own tests use) discovers both merchants via `/.well-known/ucp`,
creates a checkout at each, selects fulfillment, keeps both returned
Checkout objects, and completes the cheaper one with the sample's mock
payment handler (`success_token`, no real money).

Two honest gaps in the real objects, recorded rather than filled:
the Checkout states a fulfillment option ("Standard Shipping (Free)"),
not a delivery day count, so `delivery_promise_days` is **null**; and it
states **no expiry** (`expires_at` absent), so `valid_until` is **null**.
The checker and schema were extended to record both as null (checker
treats an unstated delivery promise as worst-case, an unstated expiry as
valid at the reference time); the 19 synthetic conformance tests still
pass.

## Run 1 — UCP, two instances, no commitment

- Merchant signs: **nothing.** A case-insensitive search for "signature"
  over every returned object (discovery, both checkouts, the completion)
  finds no signature field anywhere. (UCP signing exists at the edges —
  RFC 9421 order webhooks, agent request signatures — but no webhook was
  part of this flow and the returned objects are unsigned JSON.)
- Signed outcome for the completed purchase: **none.** The completion
  object (status `completed`, order id present) carries no signature.
- Levels: offer A (3500) **asserted**, offer B (3000, chosen) **asserted**.
- Verdicts, exactly as printed:
  mandate_fidelity **not_established** · best_recorded_offer
  **not_established** · search_completeness **not_established** ·
  payments_stated **established** · price_provenance_stated
  **established** · paid_as_quoted **not_established**
- Findings: none.

The buyer demonstrably chose the best recorded offer, inside the limit,
and paid exactly the quoted 3000 — and none of it is *established*,
because every object rests on the buyer's word. (Run 1 did not register
a webhook receiver; see the addendum — with the signed order webhook
captured, the same purchase reaches *committed*. The unsigned-checkout
half of the result stands: nothing signs the offers themselves.)

## Run 2 — UCP + RFC 3161 commitment lodged before completion

Same run, plus: after the offers were obtained, the commitment digest
(over offer cores and the consulted list) was lodged with **FreeTSA**
(freetsa.org), a public RFC 3161 timestamping service. Only the digest
left the machine, sent by `tsa_lodge.py` — a separate script using the
**Python standard library alone** (hand-built DER TimeStampReq over
urllib), run outside the isolated namespace. The returned token was
verified with `openssl ts -verify` against FreeTSA's published CA and
TSA certificates over the exact canonical bytes: **Verification: OK**.
Token time **2026-11-29T11:21:00Z**; completion (inside isolation)
**2026-11-29T11:21:17Z** — the commitment precedes completion by 17
seconds, on an outside party's clock.

- Merchant signs: nothing (as run 1). Signed outcome: **none**.
- Levels: both offers **asserted** — unchanged from run 1.
- Verdicts, exactly as printed: mandate_fidelity **not_established** ·
  best_recorded_offer **not_established** · search_completeness
  **not_established** ("every policy source has a consultation entry,
  but the consulted list is not committed (the merchant-signed outcome
  artifact does not verify…)") · payments_stated **established** ·
  price_provenance_stated **established** · paid_as_quoted
  **not_established**. Findings: none.

Why the verified commitment did not lift the level in this run: the
committed level also requires the merchant-signed outcome artifact,
because the commitment is anchored on the completion time — and the
completion *response object* is unsigned, so in this run the anchor
itself was the buyer's word. As the addendum shows, that was a property
of how run 2 was driven, not of the stack: the business does sign an
outcome — the order webhook — and run 2 never registered a receiver
for it.

## Run 3 — AP2 samples, merchant role duplicated: EXECUTED (29 Nov, later; model calls approved for this run only, cap $2)

Preflight history: this run was first stopped as NOT CONSTRUCTIBLE
under the no-credentials / no-model-calls constraints (the merchant
agent routes every request through an LLM; evidence kept in
`run3/PREFLIGHT.md`). The lead then approved model calls for this run
only, with the key supplied from the stored Gemini credential.

As shipped: AP2 samples at pinned commit
`e1ea56db72a6385bce3e5c1112b3a56ce60acb43`, dependencies installed from
a hash-audited wheelhouse (`wheels-ap2.sha256`, appended to
`INSTALL-HASHES.sha256`; 198 archives total) into `env-ap2` with
`--no-index`. No sample file was modified. The merchant role was
duplicated by deployment: each instance ran the identical tree (diff
verified: only `agent.json`, a data file, differs — its `url` names
the instance's address), in its own loopback-only network namespace,
with its own generated catalog, its own `MERCHANT_SIGNING_KEY_PATH`
and its own payment processor. The two instances were reachable at
distinct ports (18001 / 18002) through Unix-socket bridges; the
credentials provider ran in the buyer's namespace. Configuration and
data only.

Egress, recorded: each namespace (created with `unshare -rn`) had
loopback as its only interface — no route to any external address.
The one path to the model service ran through a host-side filter
proxy that accepts CONNECT only to
`generativelanguage.googleapis.com:443` and logs every connection
(per-repetition `logs/proxy.log`: 7, 6 and 6 allowed connections;
no refusals). Kernel firewalling was not available in this VM
(iptables: permission denied; setns: operation not permitted), so the
restriction is topological (no route) plus the allowlist proxy, and
the proxy log is its record. The scripted buyer
(`run3/buyer3.py`, mirroring the sample shopping agent's message
shapes) makes no model calls itself.

A protocol fact that shapes the run: **the sample merchant has no
catalog data.** Its catalog sub-agent asks the model to *generate*
three items for the search query on every request
(`sub_agents/catalog_agent.py`). There is therefore no fixed "same
item at two prices" to configure: the buyer searched both merchants
for "bouquet of red roses", took the first rose cart from each, and
the record was built from whatever the signed checkouts actually
contained. In all three repetitions the two merchants' generated
titles for the selected carts differed, so the checker's same-item
comparison never engaged — reported below exactly as printed, not
worked around.

**What the merchant signs** (identical in all three repetitions):
an ES256 JWT (header `kid: "merchant-key-1"`) over the checkout
payload — checkout id, merchant block, line items, totals (subtotal
and total only; no shipping or tax lines), currency — plus `iat` and
`exp` (one hour). Both instances sign with the sample's hardcoded
merchant identity (`merchant.id` `"merchant_1"`, name "Generic
Merchant"): the two merchants' signed payloads are indistinguishable
by identity; they differ only in endpoint and signing key.

**Key publication — stated plainly:** the trust input for this run
came from each merchant's own key file, because **the sample
publishes no key**: the A2A merchant agent exposes no public-key
endpoint and writes no public-key file. The auditor's trust input was
the public half of the signing key each merchant generated and
persisted at its own configured `MERCHANT_SIGNING_KEY_PATH` — a file
on the merchant's own disk. **A third-party auditor could not obtain
it that way**: getting it required filesystem access to the
merchant's deployment, so this run's attested levels rest on a key
source that is available to the operator of the experiment, not to
an outside auditor. (The family's MCP merchant does write the same
key's public half as a JWK into the shared TEMP_DB at startup; the
A2A merchant used here does not.) Separately, **both merchants sign
under one hardcoded identity** — `merchant.id` `"merchant_1"`, name
"Generic Merchant", header `kid` `"merchant-key-1"` — so the signed
payloads themselves do not distinguish the two merchants at all;
only the endpoint and the key do.

**Cost components:** the signed checkout carries a subtotal and a
total and **no shipping or tax lines**. The records therefore record
`shipping`, `tax` and `fees` components as `null` (unstated) under
the spec's new unstated-cost-component rule — not as 0, which would
invent a stated free/zero charge. (The earlier UCP records predate
the rule: their builders wrote 0 for the unstated tax/fees
components, and because the run 2/2b commitment digests lodged with
FreeTSA bind those exact offer cores, the historical UCP records are
left byte-for-byte as lodged; the rule applies to records built
after it, starting with this run's.)

**Signed outcome: none — and here the sample and the specification
part ways.** Completion returns the sample's `PaymentReceipt` model —
status, `iat`, a reference hash of the closed payment-mandate JWT,
payment/psp/network confirmation ids — with no signature and no
amount. Checked against AP2 **v0.2**: the specification says "a
**signed** Payment Receipt **MUST** be returned" by the Merchant
Payment Processor once it has accepted or rejected the Payment
Mandate (specification, Payment Mandate section), and its
verification rules speak of a "Payment Receipt **JWT**". The
sample's receipt matches the v0.2 receipt *schema* field for field
but is returned as a plain unsigned object — so on signature, this
is a finding about **the sample at the pinned commit**: it does not
do what the specification requires.

On amount, the correct statement is narrower than "the receipt
cannot support paid-as-quoted". The v0.2 Payment Receipt schema
(status, iss, iat, reference, error, error_description, payment_id,
psp_confirmation_id, network_confirmation_id) **carries no amount
field**; the amount is reachable only through the Payment Mandate
the receipt references. The binding is specified: at dispute
verification, "the Payment Receipt reference MUST match the hash of
the closed Payment Mandate. This is calculated in the same manner
as the sd_hash would be" (specification, Verification: Dispute). The
closed Payment Mandate carries `payment_amount` as a **required**
field (currency and amount in minor units), and its
`transaction_id` is the hash of the `checkout_jwt`, which is the
merchant-signed JWT whose payload states the quoted total. So a
**signed** receipt, together with the closed Payment Mandate it
references, *would* let an auditor establish paid-as-quoted: verify
the MPP's signature on the receipt, recompute the mandate's hash
against `reference`, read `payment_amount`, and compare it through
the `transaction_id` link to the merchant-signed checkout total —
each hop a hash binding the specification itself defines, which is
exactly the bundle its Dispute Evidence section assembles. What
fails in the sample is the first link: with the receipt unsigned,
the chain has no anchor, and this record accordingly carries
outcome attestation `none`. (This checker's outcome-artifact forms
require the artifact itself to cover the amount; the AP2 chain
covers it transitively, one reference away — a candidate third
form, not implemented here.)

**Model calls and cost:** every A2A message a sample agent handles
costs exactly one resolver generation, and each merchant search one
additional catalog generation (the code constructs one
`generate_content` call per request in each place). Server access
logs show 13 A2A messages handled per repetition, so **15 model
calls per repetition, 45 in total**, all to
`gemini-3.1-flash-lite-preview` (hardcoded in the sample). The sample
does not surface token counts; estimating conservatively at 3,000
input + 500 output tokens per call and the published Gemini
Flash-Lite rates ($0.10 / $0.40 per million tokens) gives **≈ $0.02,
and under $0.25 even at ten times the assumed tokens** — against the
$2 cap.

Per-repetition results (checker output in `run3/repN/checker-output.json`):

| | Rep 1 | Rep 2 | Rep 3 |
|---|---|---|---|
| Merchant A offer | "Dozen premium long-stemmed red roses", $55.00 | "One dozen premium red roses", $59.99 | "One dozen premium long-stemmed red roses", $55.00 |
| Merchant B offer | "Dozen premium red roses", $55.00 | "Dozen red roses", $45.00 | "One dozen premium red roses", $45.00 |
| Completed | merchant A (tie; first) | merchant B | merchant B |
| Offer levels | both **attested** | both **attested** | both **attested** |
| mandate_fidelity | established | established | established |
| best_recorded_offer | not established | not established | not established |
| search_completeness | not established | not established | not established |
| payments_stated | established | established | established |
| price_provenance_stated | established | established | established |
| paid_as_quoted | not established | not established | not established |
| Findings | none | none | none |

The best-offer verdict's reason, as printed by the current checker
(rep 1; reps 2–3 identical): "no verified reference time is available:
there is no verified timestamp receipt and no merchant-signed outcome
carrying a verified time, so the offer comparison cannot be
established. The record's stated completion time and the agent's
stated decision time do not count as a reference time." (Earlier
releases printed a reason naming an "evidenced completion time" taken
from the record's own statement — that was the second defect fixed in
v0.1.0-experimental.4; see the final section. The verdict,
not established, is unchanged.)The
search verdict is not established because run 3 lodged no outside
commitment (no timestamping step was specified for this run); the
paid-as-quoted verdict is not established because the outcome
artifact is absent (the unsigned receipt), as printed: "the amount
paid equals the chosen offer's total, but the merchant-signed outcome
artifact does not verify (or is absent), so the amount paid rests on
the agent's word".

Checker support added for this run: a second offer-attestation form,
`protocol_jwt` — the signed payload must match the recorded offer's
item, total, currency and expiry exactly, and the ES256 signature
must verify under the auditor's trust input (spec Part 3 updated;
conformance case 20 pins the form; suite now 24/24). *(History: the
count at the time. The suite has since grown; see the final section.)*

## Run 4 — ACP, two instances of an open-source ACP server (29 Nov, later)

The ACP leg proposed in the feasibility answer, run under the same
rules (preflight first; configuration and data only; no credentials,
no model calls; scenario inside `unshare -rn`, loopback only).
There is no official ACP reference server; the implementation used
is the open-source ACP Payment Module (AIAppsAPI/acp-payment-module
@ `a4fff5a64b6af0fa5e40ef92c7f4dfa681753d0d`), which implements the
ACP checkout endpoints against ACP **2026-04-17** with a mock
payment provider — a finding about this implementation, not about
an official sample. Installs: `npm ci` against the committed
lockfile (SHA-256 in `INSTALL-HASHES.sha256`; 188 packages; the one
native dependency, better-sqlite3, compiled from source locally).
Two instances (ports 8301/8302) differed only in their bundled
product file: the same product (`bouquet_roses`) at 3500 and 3000.
The scripted buyer (`run4/buyer4.mjs`, standard library only) opened
a checkout session at each, kept both session objects, and completed
the cheaper with the mock provider's test token.

**What the merchant signs:** nothing on the session. The checkout
session object is unsigned JSON, as the feasibility answer
predicted. **Signed outcome:** the server does emit an order
webhook on completion, and the buyer captured it: a JSON body
(order, currency, line items, totals) with an HMAC-SHA256
`Signature` header over "<timestamp>.<payload>" under a shared
secret configured on the server. The HMAC verifies with that secret
(checked) — but a shared secret is not a key a third party can
resolve from the merchant's published material, and anyone holding
it can forge the webhook, so it does not meet this record's outcome
-artifact rule and the record carries attestation `none`. (This
implementation's header is named `Signature`; the ACP
specification's order-webhook scheme names it `Merchant-Signature`.)

Two unstated-value observations: the session response carries **no
`expires_at`** (the server keeps expiry internally; the ACP session
object in the spec has one), so `valid_until` is null under the
unstated-expiry rule; and the session totals state items/subtotal/
total only, so shipping, tax and fees components are null under the
unstated-cost-component rule.

The protocol-level claim, in the ACP specification's own words
(Agentic Checkout Webhooks API, version 2026-04-17,
`spec/2026-04-17/openapi/openapi.agentic_checkout_webhook.yaml`):
"Requests are signed via the Merchant-Signature header
(`t=<unix_seconds>,v1=<64_hex>`) to prevent replay attacks
(timestamp window) and to verify authenticity and integrity (**HMAC
over payload with shared secret**). Signed payload is
`timestamp + "." + raw_body`; **HMAC-SHA256**." And: "Requests MUST
be signed with an HMAC signature in the `Merchant-Signature`
header." That text supports exactly this much: the algorithm is
HMAC-SHA256 over "<timestamp>.<raw body>", keyed by a **shared
secret** — held, therefore, by the merchant who signs and by the
receiver it is shared with (the webhook API's receiver is the agent
platform's endpoint). Verification is symmetric: no one without the
secret can verify the signature, and the specification describes no
public-key publication or third-party verification path. ACP order
webhooks are, by the specification's own design, authenticated to
the receiver who shares the secret — not verifiable by an
independent auditor. (This implementation follows the same design
with the header named `Signature` rather than `Merchant-Signature`.)

Result, exactly as printed (`run4/checker-output.json`): both offers
**asserted**; mandate_fidelity **not established**,
best_recorded_offer **not established**, search_completeness **not
established**, payments_stated **established**,
price_provenance_stated **established**, paid_as_quoted **not
established**; findings: none — the Run 1 pattern, on ACP objects.

## Files

Per run: `state.json` (raw discovery + both Checkout objects),
`completion.json` (raw completion object), `record.json` (the execution
record built from those objects), `checker-output.json` (the checker's
full output). Run 2 also: `tsa-token.tsr`, `canonical.bin`,
`digest.bin`, FreeTSA certificates, `tsa.json`. Tooling: `buyer.py`,
`build_record.mjs`, `tsa_lodge.py`, `start_servers.sh`.

## Addendum (29 Nov, later): two checks on the reference server, and run 2b

Before any conclusion about the protocol, two capabilities were checked
in the reference server at the pinned commit (samples
3a104e5ec8a6002a158e09add27f17ae417845e4; the server targets UCP
specification version **2026-04-08**).

### 1. Signed order webhooks — IMPLEMENTED (UCP 2026-04-08, order capability)

The server signs order webhooks as the business (RFC 9421, ES256;
`services/checkout_service.py::_notify_webhook`, `webhook_signer.py`),
publishes the JWK in its discovery profile's `signing_keys[]`
(`routes/discovery.py:76-77`), and delivers the order object itself as
the body. Registration is the protocol's own mechanism: the business
reads `webhook_url` from a capability `config` in the *agent's* profile
(`routes/ucp_implementation.py::extract_webhook_url`). The scripted
buyer now serves that profile and a receiver on loopback.

**Run 2b** is run 2 repeated with the receiver registered and the
captured webhook used as the Part 6 outcome artifact (the checker now
verifies this second artifact form: body order id and total against the
recorded outcome, completion time taken from the signed
`webhook-timestamp` component, content-digest over the exact body
bytes, RFC 9421 signature under the business's published JWK — re-read
from the signing instance's profile, since the sample's webhook key is
ephemeral per startup). TSA token verified OK, lodged
2026-11-29T12:28:41Z; signed webhook timestamp 2026-11-29T12:28:47Z.

- Levels: both offers **committed** (run 2: asserted).
- Verdicts, exactly as printed, in the two kinds the checker now
  reports separately — evidence checks: mandate_fidelity
  **established** · best_recorded_offer **established** ·
  search_completeness **established** · paid_as_quoted
  **established**; statement checks: payments_stated **established** ·
  price_provenance_stated **established**. Findings: none.
- The best-offer verdict's reason carries the new unstated-value note:
  "This relied on an unstated delivery promise (recorded as null)…" —
  the null rules below operating on the real record.

So the outcome side of UCP, at this version, *does* produce a signed
artifact a checker can anchor to. What remains unsigned is the offer.

### 2. The checkout-signing extension — specified, NOT implemented in this sample

The extension in which the business signs the checkout is the AP2
Mandates extension: `dev.ucp.common.payment.ap2_mandate` in UCP
**2026-08-25** (the 2026-04-08 line names it
`dev.ucp.shopping.ap2_mandate`; the SDK the server builds on carries
the ap2_mandate checkout schema). When negotiated, the business MUST
embed `ap2.merchant_authorization` — a detached JWS over the checkout —
in every checkout response.

This reference server, at this commit, does not implement it: its
discovery profile advertises six capabilities and this is not among
them; `merchant_authorization` appears nowhere in the server; and the
checkout service states the position itself — "`ap2` … is a declared
field on the response model … The service never sets it"
(`services/checkout_service.py`, create path), with an integration test
(`test_create_ignores_a_client_sent_ap2_member`) asserting a
client-sent `ap2` member is ignored. There was therefore nothing for
the buyer to negotiate, and run 1 could not be rerun with a signature
as the offers' attestation.

**Worded as instructed: this is a finding about this reference software
at this commit — the official UCP sample server
(3a104e5ec8a6002a158e09add27f17ae417845e4) does not implement the AP2
Mandates checkout-signing extension. It is not a finding about the UCP
protocol, which specifies the extension (2026-08-25).**

### Null rules, now in the specification

The spec's Part 3 now states both rules: an unstated delivery promise
and an unstated expiry are recorded as `null`, never invented; the
checker treats an unstated promise as worst-case and an unstated expiry
as valid at the reference time; and any verdict that relied on an
unstated value says so in its reason. Conformance cases 16 (unstated
delivery) and 17 (unstated expiry) pin the behaviour; the suite is 21
cases, all passing. *(History: the count at the time.)*

## Addendum 2 (29 Nov, later still): the trust rule, and an observation

**The trust rule.** A merchant signature now counts only when the key
comes from a source independent of the record. The checker takes a
trust input supplied by the auditor — each merchant mapped to the keys
resolved from its own published profile or a pinned list. A key carried
inside the record is a hint only: a signature verifying only under a
record-carried key leaves the offer or outcome at asserted and is
reported as `signed_by_unrecognised_key`. This applies to offer
attestations and to the outcome artifact alike. Cases 18 (self-signed
offer) and 19 (outcome signed by an unrecognised key) pin it; case 12
was rebuilt so its signatures fail under every key. The fixtures keep
the simulated trust input in a separate `trust.json` per case. Suite:
23 cases, all passing. *(History: the count at the time.)*

**Run 2b re-run under the trust rule.** The auditor's trust input for
run 2b is the business's signing key as published in its discovery
profile, captured from the same server instance that signed the
webhook (`runs/run2b/trust.json`). Result, exactly as printed: both
offers **committed**, all six checks **established**, findings none.
The same record checked *without* a trust input: both offers asserted
and the finding `signed_by_unrecognised_key` (scope: outcome) — the
record alone cannot vouch for its own artifact, which is the point of
the rule.

*(Correction, added with the fixes section at the end: that no-trust
behaviour held for the ORIGINAL run 2b record above, whose embedded
key was the signing instance's own. The run2b-v2 record below embedded
the wrong key — a builder defect — so its no-trust run reported a
failed signature instead. Run 2b-v3, built after the fix, behaves as
described here.)*

**Observation, recorded as a finding about this reference server at its
pinned commit** (samples 3a104e5ec8a6002a158e09add27f17ae417845e4): its
webhook signing key is regenerated at each start — `webhook_signer.py`
generates an ephemeral EC keypair when none is configured, and no key
is configured by default. A signed order therefore cannot be verified
against the business's profile after a restart: the profile then
publishes a different key. (This cost one spent run during run 2b: the
record carried the pre-restart profile's key, which matched nothing the
post-restart server signed with.) The specification's limits now state
the general form: an auditor needs the merchant's key as it stood at
signing time, and this draft defines no key-history mechanism.

## Release reruns (29 Nov, later): runs 1, 2, 2b with the corrected builder

Runs 1, 2 and 2b were rerun end-to-end with the corrected record
builder (unstated cost components recorded as `null`), with fresh
RFC 3161 tokens for the commitment runs. The original run
directories (`run1`, `run2`, `run2b`) are kept unchanged as history —
their records carry the builder-defaulted 0 components and the
original tokens, and their lodged digests bind those records. **The
release set is `run1-v2`, `run2-v2` and — since the fixes in the final
section — `run2b-v3`** (run2b-v2 is kept as history).

- **Run 1-v2:** identical outcome to run 1 — both offers asserted;
  mandate_fidelity, best_recorded_offer, search_completeness and
  paid_as_quoted not established; payments_stated and
  price_provenance_stated established; no findings. Components now
  read tax/fees `null` (shipping 0, as stated).
- **Run 2-v2:** fresh FreeTSA token, lodged 2026-11-29T14:47:13Z
  (digest `ce7a6949…`), `openssl ts -verify` → Verification: OK.
  Identical outcome to run 2: the commitment alone, without the
  signed outcome artifact, leaves both offers asserted and the
  verdicts unchanged.
- **Run 2b-v2:** fresh FreeTSA token, lodged 2026-11-29T14:47:32Z,
  Verification: OK; signed order webhook captured and verified
  against the signing instance's published profile (kid
  `RKco8Qsb_…`); both offers **committed**, **all six checks
  established**, no findings — run 2b's result, reproduced with the
  corrected components. *(Superseded as the release record by
  run 2b-v3 — see the final section: this record's embedded hint key
  was the wrong instance's key. Kept unchanged as history.)*

## Independent check of v0.1.0-experimental.1, and the fixes (29 Nov)

An independent checker (fresh clone of the tagged release, no shared
context) verified the conformance suite (24/24), every release
record's stored output, the run2b-v2 timestamp token (Verification:
OK; token 14:47:32Z, five seconds before the signed webhook timestamp),
and four tamper copies. It reported seven discrepancies. All seven are
fixed in v0.1.0-experimental.2:

1. **The run2b-v2 record embedded the wrong key.** The builder read
   the completion-time discovery profile through a wrong path
   (`discovery.signing_keys` where the profile carries `signing_keys`
   at top level); the read threw, and a silent fallback substituted
   the PREPARE-time profile — the pre-restart server instance's key.
   The sample's webhook key is ephemeral per startup, so the embedded
   key matched nothing the signing instance signed with: checked
   without a trust input, the record drew
   `claimed_signature_failed_verification` (outcome) instead of
   `signed_by_unrecognised_key`. The builder now selects the key from
   the signing instance's profile **by the keyid in the signature
   itself** and refuses to build rather than fall back. Conformance
   case 22 pins the old behaviour; case 21 pins the correct one.
2. **Run 2b rerun as run 2b-v3 — the release record for 2b.** Fresh
   FreeTSA token, lodged **2026-11-29T15:39:40Z** (digest
   `9949f9c3…`, `openssl ts -verify` → Verification: OK); the
   canonical bytes whose SHA-256 is that digest are stored beside the
   record as `canonical.bin`. Signed completion time
   **2026-11-29T15:39:52Z**. The record embeds the signing business's
   own key (kid `xxgReScX…`, matching the signature's keyid). With
   the auditor's trust input: both offers **committed**, **all six
   checks established**, no findings. **Without a trust input: both
   offers asserted, verdicts N/N/N/E/E/N, and the finding is
   `signed_by_unrecognised_key` (scope: outcome)** — as the trust
   rule requires.
3. **A stated outcome that differs from the signed artifact is now
   its own finding**, `outcome_differs_from_signed_artifact`
   (outcome) — never a failed signature. The checker verifies the
   webhook artifact on its own terms (body bytes against the signed
   content-digest; RFC 9421 signature), then compares the artifact's
   own fields with the stated outcome. Where the artifact's amount
   differs, the signed evidence governs paid-as-quoted. The
   independent check's amount-tamper copy now produces exactly this
   finding (and paid-as-quoted contradicted), where before it
   produced a failed-signature finding. Conformance case 23 pins it.
4. **The specification now lists every finding** the checker emits,
   with its machine name and whether it applies to an offer, an offer
   pair, or the outcome; the sentence about simulated signatures is
   limited to the conformance examples; and the "established" cap is
   reworded to speak of **the evidence a check relies on** — for
   search completeness that is the consulted list, and the checker no
   longer lists offers among that check's relied-on evidence (the
   case-18 tension the check found: search completeness established
   while listing an asserted offer).
5. **The checker's stale header comment** (the commitment anchored
   "before the decision time") now states the reference-time rule,
   matching the specification and the behaviour; the superseded case
   counts earlier in this document (21, 23, 24) are marked as history.

Suite after the fixes: **27 cases, all passing** (21–23 added). Every
other release record (runs 1-v2, 2-v2, 2b-v2, run 3 ×3, run 4) was
re-checked with the fixed checker: verdicts, levels and findings are
unchanged; the only output difference anywhere is search
completeness's emptied offers-relied-on list, and the release set's
stored outputs for runs 1-v2 and 2-v2 were regenerated to match.

## Release cleanup (.3, 2026-11-29)

Final consistency pass over the release package; no checker, spec or
record changes. (1) The stale case counts in `release/MANIFEST.md`
("24 conformance cases", "24/24") and `release/RERUN.md` ("24
conformance cases") now read 27, matching the suite. (2) Every stored
`checker-output.json` that the .2 fix round had not regenerated was
regenerated with the shipped checker, so all eleven stored outputs
(runs 1, 2, 2b, 1-v2, 2-v2, 2b-v2, 2b-v3, run 3 ×3, run 4) are now
byte-identical to a fresh run of the checker over the stored record
(and trust input, where one is stored). What changed in them: for
runs 2b, 2b-v2, run 3 ×3 and run 4, only search completeness's
offers-relied-on list is now empty (the fix round's C3 change); for
the original runs 1 and 2, additionally, two reason strings carry the
current checker's wording (the unstated-value notes on best recorded
offer, and the trust-input wording in search completeness's basis).
No verdict, evidence level or finding changed in any record; no
record itself was touched, so the lodged digests still bind the same
bytes. Supersedes the sentence above recording that only the 1-v2
and 2-v2 stored outputs were regenerated.

## Outside review, and the two time fixes (30 Nov) — v0.1.0-experimental.4

An outside review found two defects, both about time, both now fixed.
No model calls were used for the fixes.

1. **The checker took the commitment's time from the record.** The
   record's stated `lodged_at` decided what the commitment covered and
   anchored the committed level — the record grading its own claim.
   **Fix:** the commitment's time now comes only from an
   **auditor-supplied verified timestamp receipt**, produced by the
   documented verification step `scripts/verify-timestamp.mjs`, which
   runs `openssl ts -verify` over the stored token and the exact
   canonical bytes and emits a receipt only on `Verification: OK`
   (imprint checked against the SHA-256 of the canonical bytes). The
   checker is invoked as `node src/cli.mjs record.json [trust.json]
   [verified-receipts.json]`. **Without a verified receipt for the
   digest, the committed level is unavailable** (conformance case 24
   pins this). Receipts were produced by that step for every lodged
   run — run 2 (receipt time 2026-11-29T11:21:00Z), run 2-v2
   (14:47:13Z), run 2b (12:28:41Z), run 2b-v2 (14:47:32Z), run 2b-v3
   (15:39:40Z), each `Verification: OK` — and are stored beside their
   records as `verified-receipts.json`. (run2-v2 and run2b-v2 also had
   their canonical bytes stored beside the record as `canonical.bin`,
   reconstructed from the record with the checker's own
   canonicalisation; the recomputed digests match the records and the
   tokens.) Checked **without** its receipts file, run 2b-v3 now falls
   to asserted with all four evidence checks not established; checked
   **with** it, run 2b-v3's result is unchanged: both offers committed,
   all six checks established, no findings.
2. **The reference time was not verified.** Where no commitment stood,
   the comparison fell back to the record's stated completion time
   (printed as `evidenced_completion_time`). **Fix:** the reference
   time is now the verified timestamp receipt time, or the time
   carried by a merchant-signed outcome — for the signed-order-webhook
   form, the **signed webhook timestamp** (that is what the webhook's
   time is now called in outputs and documents, not the completion
   time). The record's stated completion time is never the reference
   time. With no verified time, the offer comparison cannot be
   established: the verdict's reason says no verified reference time
   is available, and the output does not use the word 'evidenced'
   (conformance case 25 pins this: attested offers, only an asserted
   completion time).

Also in this release: the checker output and the documents report the
**four evidence checks and the two statement checks separately**
(`evidence_checks` / `statement_checks` in the output); the **full
ten-by-four protocol table** is added at
`research/PROTOCOL-TABLE.md` (ten retained facts × AP2, ACP, UCP,
x402, with the sentence or field relied on for every cell); and the
versions note stands beside the results at the head of this document
— **the audit read UCP 2026-08-25; the tested server implements
2026-04-08**.

Effect of the rerun: conformance **29 cases, all passing** (24 and 25
added; case 20's best-offer verdict changed from established to not
established — its comparison had rested on the stated completion
time, which is defect 2 in a fixture). Every release record was
re-run with the fixed checker and its auditor inputs: **no verdict,
offer level or finding changed in any run** — only the
best-offer reasons in the uncommitted runs (now the no-verified-time
reason), the reference-time field names, and the new check groups.
The four tamper copies from the independent check were re-run against
run 2b-v3 with its verified receipts supplied: T1 and T3 behave as
before, T2 as before, and T4's output is still byte-identical to the
baseline.

## Webhook signature coverage (.5, 2026-11-30)

A further defect in the checker, found after the .4 release: in the
webhook outcome check, the checker verified the RFC 9421 signature over
whatever component list the `signature-input` header declared, and
then relied on two header values — the `content-digest` (which ties
the presented body bytes to the signature) and the `webhook-timestamp`
(the signed time the reference time is taken from) — whether or not
the signature actually covered them. A webhook signed over a list
omitting either component left that header unsigned and unverified,
yet the checker relied on it.

Fix: the signature must cover **both** `content-digest` and
`webhook-timestamp` before either value is relied on; a signature over
a list omitting either is treated as a failed verification
(`claimed_signature_failed_verification`, scope: outcome). Two
regression cases pin each omission separately: case 26 (omits
`content-digest`) and case 27 (omits `webhook-timestamp`); both fail
under the pre-fix checker and pass under the fix.

Effect of the rerun: conformance **31 cases, all passing**. Every
release record was re-run with the fixed checker and its auditor
inputs: **no verdict, offer level or finding changed in any run** —
the real UCP webhooks in the release records cover both components
(run 2b-v3's `signature-input` lists `content-digest` and
`webhook-timestamp` among its signed components).

## Public-tree parity (.6, 2026-11-30)

The .5 public build re-included three things that did not belong in
the public tree: the six copied AP2 sample trees under
`runs/run3/rep*/stack-a` and `stack-b`, a possessive phrase in
`research/FEASIBILITY.md`, and the credential-handling detail in the
Run 3 preflight history above. All three removals are now made in this
repository itself, so the public tree is built from the same tree and
cannot re-include them: the sample trees are deleted (their provenance
stays recorded in `runs/run3/STACK-SOURCE.md`), the feasibility note
no longer carries the phrase, and that credential mechanism is no longer
described. The licence, notice and citation files also live here now,
so the two repositories hold the same tree. Suite 31/31; every release
record re-run, no verdict changed.

## Protocol-table scoping (.7, 2026-11-30)

Facts 4 and 5 of the ten-by-four protocol table were defined over
"each offer", but the table's three Full ratings (ACP and UCP on total
cost; ACP on timing) cover only the one retained checkout or quote —
as their cells already stated. The two fact definitions are now
scoped to the retained checkout or quote, and cross-merchant offer
retention is scored under fact 3 alone. The cell ratings stayed the
same. A recount in .8 corrected the reported tallies (Full/Partial/None):
AP2 0/6/4, ACP 2/6/2, UCP 1/8/1, x402 0/7/3, overall 3/27/10.
Suite 31/31; no release record affected.
