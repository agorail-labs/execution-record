# Feasibility: one execution record from real protocol objects

Question: using public sandboxes or reference implementations of UCP, ACP
and AP2, can checkout sessions be opened at two or more merchants for the
same item, the returned objects kept, and one purchase completed? What
exists, what it would take, and what each returned object is signed by.

Answer (researched 29 Nov 2026, nothing built): yes — most cleanly on
UCP's official samples. Per protocol:

## UCP — yes, today, with shipped sample code

The official Universal-Commerce-Protocol/samples repository ships a
Python reference merchant server (rest/python/server, flower-shop
catalog) built on the official Python SDK, implementing discovery,
catalog, and checkout create/update/complete. A community Java/Spring
sample storefront and Shopify's UCP demo MCP server exist as
alternatives, but the official Python server is the one to cite.

What it would take: run two instances on two ports, stock the same item
identity in both at different prices, script a buyer that discovers both
via /.well-known/ucp, opens a checkout session at each, keeps both
returned Checkout objects, and completes one. The sample's payment
handler is a test handler — no real money moves.

Signed by: nothing on the checkout object. The returned Checkout is
unsigned JSON. Signing in UCP sits at the edges: RFC 9421 order webhooks
from the business (after the purchase), and Web Bot Auth signatures by
the agent on its requests. So every offer, chosen and unchosen alike,
tops out at "asserted" in the execution record's levels — on the
protocol's own reference software.

## ACP — yes, with one extra moving part

There is no official hosted multi-merchant ACP sandbox. What exists: the
specification's reference material; Stripe's test mode on the payment
side (Shared Payment Tokens, with test helpers to mint them); and
open-source ACP servers (e.g. the ACP payment module: full
/checkout_sessions endpoints, a product feed, and a mock payment provider
that runs the whole flow with no Stripe key and no charge).

What it would take: two instances of such a server with the same product
at different totals, sessions opened at both, one completed in mock mode
(or against Stripe test mode with a Shared Payment Token, for realism on
the payment leg).

Signed by: nothing on the session. ACP signs order webhooks
(Merchant-Signature, HMAC) after the fact; the checkout session itself is
unsigned, and the Shared Payment Token is a payment credential, not a
merchant attestation of the offer. Unchosen offers: asserted.

## AP2 — feasible locally, and the interesting exception

Google's AP2 repository ships runnable Python samples (shopping agent,
merchant agent, credentials provider, payment processor as separate
local servers), but each scenario has ONE merchant agent.

What it would take: duplicate the merchant-agent role — second port,
second catalog and prices, its own signing key — and drive both merchant
agents to the mandate stage for the same item, keeping both mandates and
completing one. The sample's LLM-driven shopping agent wants a Google API
key; the orchestration can instead be scripted directly against the
merchant agents' A2A endpoints, which keeps the run free of model calls.

Signed by: the merchant. This is the one stack where the returned object
(the cart/checkout mandate containing the merchant-signed checkout) is
genuinely merchant-signed. AP2 is therefore the exception that sharpens
the finding rather than breaking it: the signed artifact exists, but
only inside a single-merchant purchase flow, produced per merchant at
mandate stage — nothing in the flow contemplates soliciting it from
several merchants and retaining the losers.

## The expected result

On UCP and ACP objects the expectation holds in full: a record built
from shipped software would show every offer at asserted, with search and
choice resting on the agent's word. The smallest first step is the UCP
two-instance run: one scripted buyer, no spend, no model calls, and the
record it produces drops into the execution-record checker as a case with
real objects in place of fixtures.

Status: feasibility answer only. The experiment is not built; building
it, and any write-up or public release after it, remain decisions
to be taken separately, with the usual clearance for agent-commerce work.
