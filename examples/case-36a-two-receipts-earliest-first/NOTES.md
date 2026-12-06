# Two verified receipts for one digest (early-first)

Case-01, with a second verified receipt for the same commitment digest at `2026-11-01T09:55:00Z` — before every offer was obtained — listed first. The earliest verified receipt time governs, in either order: the commitment's time is 09:55, no recorded offer was obtained by then, the digest does not recompute over the eligible set, and the commitment is invalid. The companion case carries the same two receipts in the opposite order and must give the identical result. (experimental.8 took the first receipt in the list, so the two orders disagreed.)

All signatures and outside parties in this fixture are SIMULATED.
