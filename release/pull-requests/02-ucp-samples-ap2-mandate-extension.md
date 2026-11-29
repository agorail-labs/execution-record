# STAGED DRAFT — not filed. Target: UCP samples repository
# (Universal-Commerce-Protocol/samples), pinned commit 3a104e5.

Title: AP2 Mandates extension (checkout signing) is specified but
not implemented in the reference server

Body:

The AP2 Mandates extension (`dev.ucp.common.payment.ap2_mandate` in
UCP 2026-08-25; `dev.ucp.shopping.ap2_mandate` in the 2026-04-08
line) specifies the business signing the checkout. The reference
server at 3a104e5 does not implement it:

- the served profile advertises only checkout, cart, order,
  discount, fulfillment and buyer_consent capabilities;
- `services/checkout_service.py` notes the `ap2` member "is not
  declared on the create request… The service never sets it";
- `integration_test.py::test_create_ignores_a_client_sent_ap2_member`
  asserts that a client-sent `ap2` member is not echoed.

So a buyer cannot obtain a business-signed checkout from the
reference server, although signed order webhooks (RFC 9421) are
implemented. This is filed as a question: is the extension planned
for the sample, or should the sample's documentation state that it
is not implemented?

Found while building execution records from the sample objects
(execution-record reference, runs 1/2b): offers from this server top
out at the asserted/committed levels because the checkout itself is
unsigned.
