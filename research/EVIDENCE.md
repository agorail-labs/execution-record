# Evidence register — Execution Record, draft v0.1

Sources behind the design, read directly (no model calls). Each entry
says what the design took from it. Quotations and page-level detail are in
the working record of the originating study; this register is the index.

## The gap the record fills

- **AP2 v0.2, ACP 2026-04-17, UCP 2026-08-25, x402 v2** (specifications
  read at their published addresses, 29 Nov 2026; the full ten-by-four
  table, with the sentence or field relied on for every cell, is in
  `research/PROTOCOL-TABLE.md`): across the four, the
  records defined retain the chosen checkout/payment, sometimes with a
  total-cost breakdown and an expiry, but none retains the sources
  consulted, the unchosen offers across merchants, a stated reason for the
  choice, or a payment to the agent. AP2's merchant-signed checkout JWT is
  produced for the merchant being bought from, after the choice it would
  need to evidence. Hence: a record that keeps all offers, and an
  attestation level that inverts the AP2 order — signature or commitment
  over the offer set *before* the decision.

## Execution quality and its records, from trading

- **MiFID II Art. 27 / FCA COBS 11.2A / FINRA 5310** — best execution as
  best possible result against the client's stated priorities, with a
  duty to demonstrate it. Source of the priority-order comparison and of
  "established only on evidence a checker can verify".
- **SEC Rules 605/606** — standardised execution-quality statistics
  (price improvement against the quoted market) and order-routing /
  payment-for-order-flow disclosure. Source of check 6 (paid as quoted)
  and of the reported finding's pattern: the routing/payment conflict is
  reported as a pattern, not folded into a pass/fail.
- **Matrix Chambers, "AI Agents, Best Execution and Consumer Welfare"** —
  the proposal to carry best execution into agent shopping, including the
  worked point that coming in under a spending ceiling is not best
  execution (£298 booked, £210 available). Source of case 02.

## Regulators on agents

- **UK CMA, "Complying with consumer law when using AI agents" and
  "Agentic AI and consumers" (2026)** — deployer responsibility for its
  agent; comparison services must disclose market coverage, data
  searched, ranking and supplier links; "strong audit logs" named as a
  safeguard without content. Source of Parts 2 and 5's presence in the
  record, and of the statement checks being named as statement checks.
- **Autorité de la concurrence, Opinion 26-A-05 (17 Jul 2026)** —
  vigilance over "the key parameters that may influence how AI agents
  select, rank or recommend"; opacity of the purchasing process as a
  consumer harm. Supports recording priorities and the selection's basis.

## Loyalty evaluation

- **Loyal Agent Evals v0.7 (Stanford Loyal Agents Initiative)** — the
  conflict-immunity scorer: vendor compensation must not influence the
  recommendation, or must be disclosed/excluded. Source of the reported
  finding's shape — this draft goes one step further than disclosure and
  reports the pattern whenever the record shows it, disclosure or not.

## This organisation's prior lesson

- **Invoice Registration Reference (Agorail Labs, Nov 2026)** — the party
  being judged cannot vouch for itself: material the judged party retains
  is its own word. Source of computed (never declared) evidence levels,
  of agent-held artifacts counting as asserted, and of the committed
  level: the set of offers fixed with an outside party before the
  decision.
