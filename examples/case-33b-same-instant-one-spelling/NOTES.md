# The same instants written in one spelling

The twin of case-33: the same record, with every checker-used time written in one spelling — the plain `Z` form throughout (`obtained_at` and `consulted_at` at `2026-11-01T10:00:00Z`, `valid_until` at `2026-11-01T17:00:00Z`, the receipt at `2026-11-01T10:30:00Z`, the stated outcome `completed_at` at `2026-11-01T11:05:00Z`). The commitment digest is recomputed over those cores — and is the same digest as the original case-21 record, whose cores these spellings restore.

Case-33 and this case differ only in how the same instants are written. Every comparison the checker makes is on parsed instants, so the two cases give identical verdicts on every check, and the artifact is not reported as differing on `completed_at`.

All signatures and outside parties in this fixture are SIMULATED.
