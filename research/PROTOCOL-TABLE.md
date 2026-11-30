# The ten-by-four protocol table

For **AP2 v0.2**, **ACP 2026-04-17**, **UCP 2026-08-25** and **x402
Protocol Version 2** (versions as published, read directly on
29 Nov 2026; no model calls): whether the records each protocol
defines retain ten facts. This is the full table behind the summary
in `EVIDENCE.md`; every cell gives its rating and the sentence or
field relied on, with its address.

Rating rule: **Full** = the record as defined carries every component
of the fact; **Partial** = at least one component, with the missing
components named; **None** = no field for it in the record as defined.

The ten facts: (1) the buyer's instruction and priorities; (2) the
sources consulted; (3) offers obtained and not chosen, across all
merchants consulted (cross-merchant offer retention is scored under
this fact alone); (4) the total cost of the retained checkout or
quote, including shipping, tax and fees; (5) when the retained
checkout or quote was created and how long it was valid; (6) the
merchant's attestation of each offer; (7) the choice and its stated
reason;
(8) any payment from a merchant or source to the agent or its
provider; (9) whether a price was set using the buyer's data;
(10) whether a third party can retrieve the record later.

## AP2 v0.2

Records: open/closed Checkout Mandate, open/closed Payment Mandate,
Checkout and Payment Receipts — https://ap2-protocol.org/ap2/specification/

| # | Rating | Sentence or field relied on |
|---|---|---|
| 1 | Partial | Open-mandate constraints only: `checkout.line_items` with `acceptable_items`, `checkout.allowed_merchants`, `payment.amount_range`, `payment.budget`, `payment.allowed_payees`. No instruction text: mandate contents are assembled after the agent "has determined what task the user wishes it to perform. The exact details of how this is achieved is outside of the scope of this specification". (ap2-protocol.org/ap2/checkout_mandate/ §Constraints; /ap2/payment_mandate/ §Payment Mandate Constraints) |
| 2 | None | No field in any mandate or receipt; product discovery by the Shopping Agent is out of scope, same passage as (1). |
| 3 | None | Only the one closed checkout is bound, by `checkout_jwt` / `checkout_hash` in the closed Checkout Mandate. Acceptable items/merchants in an open mandate are permissions, not offers obtained. |
| 4 | Partial | Chosen checkout only, and only as a single amount: Payment Mandate `payment_amount` — "Transaction amount object containing currency … and amount". No required shipping/tax/fee breakdown; the checkout payload itself is "outside the scope of this specification, when used with [UCP] this MUST be the Checkout object", so any breakdown is UCP's, not AP2's. Nothing for unchosen offers. |
| 5 | Partial | Mandates carry optional `iat` "The creation timestamp" and `exp` "The expiration timestamp" — but these date the mandate, are optional, and no field dates the merchant's offer or its validity. |
| 6 | Partial | Full attestation for the chosen offer only: "The Merchant MUST provide a merchant-signed JWT containing the Checkout", bound into the mandate by hash. No attestation of unchosen offers, which are not retained. |
| 7 | Partial | Choice: the closed mandates plus Receipt `status` (`Success`/`Error`). No reason field anywhere; a receipt's only explanatory fields are `error` / `error_description`, present only on error. |
| 8 | None | No field in either mandate or either receipt. |
| 9 | None | No such field. `risk_data` in the Payment Mandate is risk signals from the Trusted Surface, not a pricing-provenance flag. |
| 10 | Partial | Mandates and receipts "can be brought together to provide a non-repudiable picture of the transaction", and the Checkout pair "MAY be able to be provided by" the Shopping Agent or Merchant — but "retention, and retrieval requirements are outside the scope of this specification", and automated retrieval is expressly a future possibility, not a defined mechanism. |

**AP2 tally: 0 full / 6 partial / 4 none.**

## ACP — Agentic Commerce Protocol, 2026-04-17

Record: the Checkout Session (and the Order returned on completion) —
https://www.agenticcommerce.dev/docs/reference/checkout

| # | Rating | Sentence or field relied on |
|---|---|---|
| 1 | Partial | The create request carries only the operative selection — `items` (`id`, `quantity`), `buyer` name/email, `fulfillment_address`. No instruction text and no priorities (price vs. speed vs. quality) field. |
| 2 | None | A session is with one seller; no field lists other sellers, feeds or catalogs consulted before it was created. |
| 3 | Partial | Within this one seller only: `fulfillment_options` — "Available fulfillment options" — are retained alongside `selected_fulfillment_options` — "Currently selected fulfillment options". Product or seller alternatives not chosen are not retained, and updates replace session state. |
| 4 | Full | For the retained session and its fulfillment options: session `totals[]` type enum includes `fulfillment`, `tax`, `fee` and `total`; line items carry "base_amount, discount, subtotal, tax, and total", and each fulfillment option carries its own `totals` (e.g. shipping option, `fulfillment` 599). |
| 5 | Full | For the retained session/quote: `created_at` "RFC 3339 timestamp when the session was created", `expires_at` "when the session expires", plus `quote_id` / `quote_expires_at` "when the quote expires". Not defined for pre-session catalog offers. |
| 6 | Partial | The seller is the authoritative source — "Each API call returns the latest authoritative checkout state" — but session responses are not signed. Signing exists only downstream: order webhooks carry a `Signature` / HMAC `Merchant-Signature`, which attests the order event, not each offer. |
| 7 | Partial | Choice: session `status` (`completed`), its line items and `selected_fulfillment_options`. No reason field; `messages[]` are seller-to-buyer info/warnings/errors, not the buyer's or agent's stated reason for choosing. |
| 8 | Partial | `AffiliateAttribution` records an attribution provider, `publisher_id`, `campaign_id` and source for "crediting third-party publishers" — but it is "Write-only: not returned in responses", and defines no amount actually paid; the `commission_rate: 0.15` in the docs is only an example value inside the free-form metadata map. |
| 9 | None | No such field. Buyer identity/address are retained and the seller calculates pricing and tax, but nothing records whether buyer data set the price. |
| 10 | Partial | `GET /checkout_sessions/{id}` "Retrieves the current state of an existing checkout session" and completion returns an `order` — but retrieval is by the authenticated agent using the merchant-issued bearer token, the session has an `expires_at`, and no retention period or third-party/dispute retrieval is defined. |

**ACP tally: 2 full / 6 partial / 2 none.**

## UCP — Universal Commerce Protocol, 2026-08-25

Records: Checkout (`dev.ucp.shopping.checkout`) and Order
(`dev.ucp.shopping.order`) — https://ucp.dev/2026-08-25/specification/shopping/checkout/
and …/shopping/order

*Version note: this audit read UCP **2026-08-25**. The reference
server tested in `runs/` implements UCP **2026-04-08**; cells here
describe the specification as read, not the tested server.*

| # | Rating | Sentence or field relied on |
|---|---|---|
| 1 | Partial | Catalog/Cart `context.intent` — "Background context describing buyer's intent (e.g., 'looking for a gift under $50')… Informs relevance, recommendations, and personalization" — plus the `line_items` actually submitted. Checkout itself has no instruction or priority-ranking field; its `context` is "Provisional buyer signals for relevance and localization—not authoritative data". |
| 2 | None | Checkout is per-Business, discovered from that Business's `/.well-known/ucp` profile. The Checkout schema (id, line_items, buyer, context, signals, attribution, status, currency, totals, …) has no consulted-sources field. `attribution` is referral/campaign context, not sources consulted for offers. |
| 3 | Partial | Within one Business only: the Fulfillment extension retains `groups[]` with selectable `options[]` (e.g. Standard $5, Express $10) alongside `selected_option_id`. Catalog offers from other Businesses, and offers from this Business not taken into checkout, are not retained — catalog responses "are not transactional commitments" and are session-specific. |
| 4 | Full | For the retained checkout/order: `totals[]` well-known types are `subtotal`, `discount`, `items_discount`, `fulfillment` ("Shipping, delivery, or pickup charges"), `tax`, `fee`, `total` ("Authoritative grand total (exactly one)"), with the invariant that the non-total entries sum to the total. The Order carries the same required `totals`. |
| 5 | Partial | Validity only: Checkout `expires_at` — "RFC 3339 expiry timestamp. Default TTL is 6 hours from creation if not sent". The Checkout schema defines no `created_at`/obtained-at field, and the expiry is optional. |
| 6 | Partial | For the chosen transaction: the Business's totals are authoritative ("Businesses are the authoritative source for presented totals") and order webhooks "MUST be signed by the business… Signatures follow the Message Signatures specification (RFC 9421)". No signed attestation of unchosen offers, which are not retained as offers. |
| 7 | Partial | Choice: a `completed` checkout and the resulting Order — "Orders represent confirmed transactions… They provide a complete record of what was purchased" — plus fulfillment `selected_option_id`. No reason field in Checkout or Order. |
| 8 | Partial | `attribution` is retained and snapshotted onto the Order — "Businesses MAY surface a snapshot of the originating checkout's `attribution` on the order. Read-only on the order" — recording referral source/campaign/click IDs, but no amount, rate or payment to the agent, platform or any source. |
| 9 | Partial | The inputs are retained and expressly price-relevant — Cart `context`: "Merchant uses for pricing, availability, currency"; `buyer`: "Optional buyer information for personalized estimates"; and on `context.eligibility` claims a Business "MAY adjust `price` / `list_price` directly". But no field in the Checkout or Order records whether buyer data *did* set this price. |
| 10 | Partial | Defined retrieval exists for the platform: Get Checkout, Get Order, and the Order's required `permalink_url` — "Permalink to access the order on merchant site". But reads are authenticated to the originating platform, and for checkouts "After cancellation or completion it is up to the business on what to return (i.e this can be a long lived state or expire after a particular TTL)" with "no specific enforcement for a TTL". No third-party (disputant/regulator) retrieval or retention period is defined. |

**UCP tally: 1 full / 8 partial / 1 none.**

## x402 — Protocol Version 2

Records: `PaymentRequired`, `PaymentPayload`, `SettlementResponse` —
https://github.com/x402-foundation/x402/blob/main/specs/x402-specification-v2.md §5

| # | Rating | Sentence or field relied on |
|---|---|---|
| 1 | Partial | Only the target: `resource` — `url` "URL of the protected resource", optional `description`/`serviceName`, echoed in the payload. No instruction text and no priorities; "Client-side budget management" is expressly out of scope. |
| 2 | None | `PaymentRequired` comes from the one resource server being paid; no field lists other sources consulted. (Bazaar/discovery is an extension for finding resources, not a field in these records.) |
| 3 | Partial | At offer time, `accepts` — "Array of payment requirement objects defining acceptable payment methods" — lists them all, from that one server only. But the durable records retain only the chosen one: `PaymentPayload.accepted` is the single "PaymentRequirements object indicating the payment method chosen", and `SettlementResponse` has no accepts list at all. |
| 4 | Partial | A single figure per option: `amount` — "Required payment amount in atomic token units", with `asset` and `payTo`. No shipping/tax/fee components or breakdown is defined. |
| 5 | Partial | No timestamp on `PaymentRequired` at all. Validity appears only for the chosen payment: `maxTimeoutSeconds` — "Maximum time allowed for payment completion" — and, in the exact-EVM payload, authorization `validAfter` / `validBefore`. Nothing records when an offer was obtained. |
| 6 | Partial | The offer is server-issued — the resource server "responds with a payment required signal containing the `PaymentRequired` object" — but the core schema defines no signature or attestation field over it. The only signature in the record is the *payer's*, in `PaymentPayload.payload.signature`. |
| 7 | Partial | Choice: `PaymentPayload.accepted` (above). No reason field; `SettlementResponse` adds only `success`, `transaction`, `network`, `payer`, optional `amount`. |
| 8 | None | No field. The recorded payment runs the other way, to `payTo`; facilitator fees are not a field in any of the three records. |
| 9 | None | No such field; `amount` is server-set in `PaymentRequired` with no provenance flag. |
| 10 | Partial | Only the settlement leg: `SettlementResponse.transaction` — "Blockchain transaction hash" — is publicly retrievable on-chain by anyone, showing amount/payer/recipient. The `PaymentRequired` and `PaymentPayload` themselves have no defined retention or retrieval mechanism; session handling is out of scope. |

**x402 tally: 0 full / 7 partial / 3 none.**

## Headline pattern

**Overall tally: 3 full / 27 partial / 10 none (40 cells).**

No protocol retains sources consulted, offers not chosen across
merchants, a stated reason for the choice, or a payment to the agent —
the only Full cells in all 40 are ACP and UCP on the total-cost
breakdown of the one retained checkout, and ACP on that session's
creation/expiry timestamps.
