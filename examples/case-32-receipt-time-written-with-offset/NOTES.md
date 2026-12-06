# Receipt time written with a +01:00 offset

Case-01, with one change in the auditor's input: the verified receipt time is written `2026-11-01T11:30:00+01:00` — the same instant as case-01's `2026-11-01T10:30:00Z`, and earlier than the signed outcome time `2026-11-01T11:05:00Z`. Times are compared as instants, so the commitment stands exactly as in case-01. (experimental.8 compared the two as text and invalidated the commitment.)

All signatures and outside parties in this fixture are SIMULATED.
