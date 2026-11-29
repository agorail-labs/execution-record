# Commitment recorded, but no verified timestamp receipt supplied

Case 08b's record, unchanged — a genuine outside commitment, a verifying
merchant-signed outcome — but the auditor's input carries **no verified
timestamp receipt** for the commitment's digest. The checker must not take
the commitment's time from the record: the record's stated `lodged_at` is
the record's own claim. Without a receipt produced by the verification
step (scripts/verify-timestamp.mjs: `openssl ts -verify` over the token
and the canonical bytes), the committed level is unavailable, both offers
fall to asserted, and the evidence checks are not established — the same
verdicts as case 08a, reached for a different reason. The two statement
checks still pass on the statements' presence.

All signatures and outside parties in this fixture are SIMULATED.
