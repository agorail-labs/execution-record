# Signed order webhook whose signature omits the webhook-timestamp component

The webhook's RFC 9421 signature verifies under the trust input — over a component list that omits webhook-timestamp. The signed webhook timestamp is therefore unsigned: it cannot serve as the verified reference time, and under the coverage rule neither signed value may be relied on, so the artifact does not attest the outcome. The checker reports claimed_signature_failed_verification (scope: outcome), the committed level is unavailable and the offers stay asserted. Regression case for the coverage rule: the signature must cover both the content digest and the signed webhook timestamp before either is relied on.

All signatures and outside parties in this fixture are SIMULATED.
