# Merchant-signed protocol JWT offers (AP2 form)

Both offers are attested by an ES256 JWT in the AP2 checkout form: the signed payload IS the offer (item title, totals, currency, iat/exp), and the recorded fields match it exactly. Both verify under the auditor's trust input, so both offers are attested and mandate fidelity is established. But there is no verified reference time — no verified timestamp receipt and no merchant-signed outcome carrying a time — so the best-offer comparison cannot be established: the record's stated completion time does not count. There is no outside commitment (search completeness not established) and no signed outcome artifact (paid-as-quoted not established). Fixture added with run 3, whose real AP2 objects use this form.

All signatures and outside parties in this fixture are SIMULATED.
