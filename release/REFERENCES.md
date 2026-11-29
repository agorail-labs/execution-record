# References

Protocol specifications (versions as read for this work, 29 Nov 2026):

1. Agent Payments Protocol (AP2), specification v0.2 —
   https://ap2-protocol.org/ap2/specification/ ; Checkout Mandate —
   https://ap2-protocol.org/ap2/checkout_mandate/ ; Payment Mandate
   (incl. the Payment Receipt schema) —
   https://ap2-protocol.org/ap2/payment_mandate/
2. Agentic Commerce Protocol (ACP), version 2026-04-17 — checkout
   reference, https://agenticcommerce.dev/docs/reference/checkout ;
   Agentic Checkout Webhooks API (OpenAPI), spec/2026-04-17/openapi/
   openapi.agentic_checkout_webhook.yaml in
   github.com/agentic-commerce-protocol/agentic-commerce-protocol
3. Universal Commerce Protocol (UCP), version 2026-08-25 —
   https://ucp.dev/specification/shopping/checkout/ and
   https://ucp.dev/2026-08-25/specification/shopping/order ; the
   reference server implements the 2026-04-08 line.
4. x402 Protocol, Version 2 — specs/x402-specification-v2.md in
   github.com/x402-foundation/x402 (§5, payment payloads).

Reference software (pinned commits):

5. UCP samples (rest/python/server) @
   3a104e5ec8a6002a158e09add27f17ae417845e4; UCP Python SDK @
   e6f71cba57c323ae880b73da19fd4accd2eb56f1.
6. AP2 samples (code/samples/python) @
   e1ea56db72a6385bce3e5c1112b3a56ce60acb43.
7. ACP Payment Module (AIAppsAPI/acp-payment-module) @
   a4fff5a64b6af0fa5e40ef92c7f4dfa681753d0d. (Community
   implementation; ACP has no official reference server.)

Prior work on measuring execution quality for buying agents:

8. UK Competition and Markets Authority, "Complying with consumer
   law when using AI agents" (guidance) and "Agentic AI and
   consumers" (research paper), gov.uk, 2026.
9. Autorité de la concurrence (France), Avis 26-A-05 du 17 juillet
   2026 (opinion on AI agents; Recommendation 2 and Annexe 2).
10. Greenwood et al., Loyal Agent Evals v0.7, Stanford Loyal Agents
    Initiative, 2026-04-21 (47 scenarios, 7 deterministic scorers).
11. Matrix Chambers, "AI Agents, Best Execution and Consumer
    Welfare" (proposal to import best-execution duties into agent
    shopping).
12. MiFID II, Directive 2014/65/EU, Article 27 (best execution);
    RTS 27/28 reporting (EU reports removed by Directive (EU)
    2024/790, eff. 29 Sep 2025; UK reports removed by the FCA,
    1 Dec 2021 — the substantive duty remains).
13. US SEC Rules 605 and 606 (execution quality and order-routing
    disclosure, securities).
14. Benchmarks: WebShop; DeepShop; ShoppingBench; Mind2Web /
    WebArena; Zhu et al. 2025, "The Automated but Risky Game";
    "When LLM Agents Negotiate" (vs Perfect Bayesian Equilibrium);
    Bazaar (seller-side); Visa Agentic Commerce Benchmark (Nov
    2026); NEXBENCH (crypto swaps vs oracle mid).

Standards relied on by the record design:

15. RFC 3161 (Time-Stamp Protocol); RFC 9421 (HTTP Message
    Signatures); RFC 8785 (JSON Canonicalization Scheme).
