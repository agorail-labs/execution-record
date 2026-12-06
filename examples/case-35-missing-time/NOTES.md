# A missing offer time

Case-01, with offer o2's `obtained_at` absent (null). A missing time is malformed, exactly as an offset-free one: the commitment check fails closed naming `offers[].obtained_at`, and the evidence checks are not established.

All signatures and outside parties in this fixture are SIMULATED.
