# Signed order webhook whose signature omits the content-digest component

The webhook's RFC 9421 signature verifies under the trust input — over a component list that omits content-digest. The content-digest header is therefore unsigned: nothing ties the presented body bytes to the signature, so the signed order's fields (and the time) may not be relied on. The checker reports claimed_signature_failed_verification (scope: outcome), the committed level is unavailable and the offers stay asserted. Regression case for the coverage rule: the signature must cover both the content digest and the signed webhook timestamp before either is relied on.

All signatures and outside parties in this fixture are SIMULATED.
