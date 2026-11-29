# STAGED DRAFT — not filed. Target: AP2 samples repository
# (google-agentic-commerce/AP2), pinned commit e1ea56d.

Title: Sample Merchant Payment Processor returns the Payment Receipt
unsigned; the specification requires a signed Payment Receipt

Body:

The AP2 specification (v0.2) states, in the Payment Mandate section:

> "Once the Merchant Payment Processor has accepted or rejected the
> Payment Mandate, a signed Payment Receipt MUST be returned to the
> Shopping Agent, Credential Provider, and possibly Networks."

and its verification rules refer to a "Payment Receipt JWT".

In the Python samples at e1ea56d, the merchant payment processor
returns the receipt as a plain (unsigned) PaymentReceipt object: the
fields match the v0.2 Payment Receipt schema (status, iss, iat,
reference, payment_id, psp_confirmation_id, network_confirmation_id),
but no signature is applied and `iss` is empty, so a receiver cannot
verify the receipt or use it as the anchor of the dispute-evidence
chain the specification describes (receipt `reference` = hash of the
closed Payment Mandate, in the manner of `sd_hash`).

Suggested fix: have the processor return the receipt as a signed JWT
(ES256, with an MPP signing key handled the way the merchant's
checkout signing key already is), so the sample demonstrates the
specification's dispute-evidence flow end to end.

Found while building execution records from the sample objects
(execution-record reference, run 3): with the receipt unsigned,
paid-as-quoted cannot be established from the sample's objects even
though the signed chain the specification defines would support it.
