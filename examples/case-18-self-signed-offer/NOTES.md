# A self-signed offer with its own key in the record

The chosen offer's signature verifies perfectly - under a key the record itself supplies, belonging to no merchant. A key carried inside the record under judgement is a hint, not evidence: the auditor's trust input (trust.json, kept separate from the record) holds the merchant's real key, under which the signature does not verify. The chosen offer stays asserted and the finding signed_by_unrecognised_key is reported. The commitment itself is genuine (the outcome artifact verifies under trust), so search completeness is established and the unchosen offer is committed - but every check that relies on the chosen offer is capped: mandate fidelity, the comparison, and paid-as-quoted are not established.

All signatures and outside parties in this fixture are SIMULATED.
