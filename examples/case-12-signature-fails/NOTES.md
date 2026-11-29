# A claimed merchant signature that fails to verify

Both offers carry simulated signatures made with a stranger's key but presented under the merchant's own public key - so they fail under the auditor's trust input AND under the key carried in the record. The offers fall to asserted, the evidence-bearing checks are capped at not established, the statement checks still pass on the statements' presence - and the failed claims are reported as a finding (claimed_signature_failed_verification), because a claimed signature that does not verify is evidence of a false claim, not merely a missing one.

All signatures and outside parties in this fixture are SIMULATED.
