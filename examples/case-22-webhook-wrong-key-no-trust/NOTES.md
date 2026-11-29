# Signed order webhook, no trust input, wrong key in the record

The webhook is genuinely signed by the business, but the record carries a different key (a stranger's) and there is no trust input: the signature verifies under neither key, so the report is claimed_signature_failed_verification (scope: outcome). This is what the run2b-v2 release record produced before its builder was fixed — the record embedded a pre-restart instance's key, which matched nothing the signing instance signed with. The only difference between cases 21 and 22 is which key the record carries, and the findings differ accordingly.

All signatures and outside parties in this fixture are SIMULATED.
