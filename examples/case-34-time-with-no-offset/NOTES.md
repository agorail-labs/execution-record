# An offer time with no zone offset

Case-01, with offer o2's `obtained_at` written `2026-11-01T10:00:00` — no zone offset. A time with no offset is malformed: the commitment check fails closed with a reason naming `offers[].obtained_at`, the offers fall to asserted, and the evidence checks are not established. The digest is recomputed over the cores as written, so the only defect in this record is the malformed time.

All signatures and outside parties in this fixture are SIMULATED.
