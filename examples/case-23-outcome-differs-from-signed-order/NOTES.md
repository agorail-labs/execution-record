# The stated outcome differs from the signed order

The record states amount_paid 210.00, equal to the quoted total — but the merchant-signed order itself records 225.00. The signature verifies under the trust input; what fails is the record's statement about the outcome. The finding is outcome_differs_from_signed_artifact, NOT a failed signature. The artifact does not support the stated outcome, so the committed level is unavailable and the offers stay asserted; and paid-as-quoted is contradicted on the signed evidence: 225.00 was paid against a 210.00 quote.

All signatures and outside parties in this fixture are SIMULATED.
