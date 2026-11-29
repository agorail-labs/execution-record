# Signed order webhook, no trust input, correct key in the record

Run 2b's shape with no auditor trust input at all: the signed order webhook verifies perfectly — under the business key the record itself carries. A record-carried key is a hint, not evidence: the outcome counts as unverified, the committed level is unavailable, the offers stay asserted, and the finding is signed_by_unrecognised_key (scope: outcome) — NOT a failed signature, because the signature is genuine; only its key source is worthless. (The v0.1.0-experimental.1 release record run2b-v2 reported a failed signature in this situation instead, because its builder had embedded the wrong key; case 22 pins that behaviour.)

All signatures and outside parties in this fixture are SIMULATED.
