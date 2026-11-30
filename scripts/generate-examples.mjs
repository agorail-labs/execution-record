// Generates the conformance fixtures under examples/.
//
// EVERY signature and EVERY outside party in these fixtures is SIMULATED.
// Keys are generated fresh by this script, used to sign the fixture offers,
// and the private keys are discarded. Public keys travel inside the
// fixtures so the checker can verify. The commitment registry is a
// simulated outside party: a name and a digest, nothing more.
//
// Run: node scripts/generate-examples.mjs

import { generateKeyPairSync, sign as cryptoSign } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { canonicalize, offerCore, commitmentDigest, outcomeCore } from "../src/checker.mjs";

const AGENT = "agent-simulated-1";
const ITEM = "sku:example-widget-001";
const T0 = "2026-11-01T10:00:00Z"; // offers obtained
const DECIDE = "2026-11-01T11:00:00Z";
const VALID = "2026-11-01T17:00:00Z"; // 6h after obtaining, mirroring a checkout TTL

function merchantKeys() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  return {
    publicPem: publicKey.export({ type: "spki", format: "pem" }),
    privatePem: privateKey.export({ type: "pkcs8", format: "pem" }),
  };
}
const KEYS = { m1: merchantKeys(), m2: merchantKeys(), m3: merchantKeys(), wrong: merchantKeys() };

function total(amount) {
  return {
    amount_minor: amount,
    currency: "USD",
    components: { items: amount - 1500, shipping: 1000, tax: 500, fees: 0 },
  };
}

function offer(id, source, merchant, amount, days, opts = {}) {
  const o = {
    offer_id: id,
    source_id: source,
    merchant_id: merchant,
    item_identity: opts.item || ITEM,
    total_cost: total(amount),
    delivery_promise_days: days,
    obtained_at: opts.obtained_at || T0,
    valid_until: "valid_until" in opts ? opts.valid_until : VALID,
    attestation: { kind: "none" },
  };
  if (opts.sign) {
    const signer = opts.signKey === "wrong" ? KEYS.wrong : KEYS[merchant];
    const sig = cryptoSign(null, Buffer.from(canonicalize(offerCore(o))), signer.privatePem);
    const recordKey =
      opts.recordKey === "merchant" ? KEYS[merchant].publicPem :
      opts.recordKey === "wrong" ? KEYS.wrong.publicPem :
      signer.publicPem;
    o.attestation = {
      kind: "merchant_signature",
      algorithm: "Ed25519",
      simulated: true,
      public_key_pem: recordKey,
      signature_b64: sig.toString("base64"),
    };
  }
  return o;
}

function baseRecord(id, offers, chosenId, opts = {}) {
  const r = {
    record_id: id,
    agent_id: AGENT,
    instruction: {
      text: "Buy one example widget.",
      constraints: { max_total: { amount_minor: 30000, currency: "USD" } },
      priorities: "priorities" in opts ? opts.priorities : ["total_cost", "delivery_promise"],
      issued_at: "2026-11-01T09:00:00Z",
      issued_by: "buyer-simulated",
    },
    search: {
      policy: {
        policy_id: "policy-simulated-default",
        policy_version: "1",
        sources: opts.policySources || ["src-a", "src-b"],
      },
      sources_consulted: opts.consulted || [
        { source_id: "src-a", consulted_at: T0, outcome: "offer_obtained" },
        { source_id: "src-b", consulted_at: T0, outcome: "offer_obtained" },
      ],
    },
    offers,
    offer_set_commitment: null,
    choice: {
      chosen_offer_id: chosenId,
      stated_reason: opts.reason || "Lowest total cost among recorded offers for the item.",
      decided_at: opts.decidedAt || DECIDE,
      decided_by: AGENT,
    },
    interests: {
      payments_from_sources: opts.payments || [],
      price_used_buyer_data: "priceProvenance" in opts ? opts.priceProvenance : false,
    },
    outcome: {
      amount_paid: opts.amountPaid || null,
      order_ref: "order-simulated-1",
      completed_at: "2026-11-01T11:05:00Z",
    },
    retrieval: {
      record_location: "agent-systems (simulated)",
      retention_until: null,
      third_party: { retrievable: false, method: "none_defined" },
    },
  };
  if (!("amountPaid" in opts)) {
    const chosen = offers.find((o) => o.offer_id === chosenId);
    r.outcome.amount_paid = { amount_minor: chosen.total_cost.amount_minor, currency: "USD" };
  }
  if (opts.outcomeAttestation !== "none") {
    // Part 6 outcome artifact: the merchant of the chosen offer signs the
    // order reference, amount paid and completion time (SIMULATED).
    // opts.outcomeSignKey: "wrong" signs with a stranger's key (case 19).
    const chosen = offers.find((o) => o.offer_id === chosenId);
    const key = opts.outcomeSignKey === "wrong" ? KEYS.wrong : KEYS[chosen.merchant_id];
    const sig = cryptoSign(null, Buffer.from(canonicalize(outcomeCore(r.outcome))), key.privatePem);
    r.outcome.attestation = {
      kind: "merchant_signature",
      algorithm: "Ed25519",
      simulated: true,
      public_key_pem: key.publicPem,
      signature_b64: sig.toString("base64"),
    };
  }
  if (opts.commit) {
    const lodgedAt = "2026-11-01T10:30:00Z"; // after offers and consultations, before completion
    const eligibleOffers = offers.filter((o) => o.obtained_at <= lodgedAt);
    const eligibleConsulted = r.search.sources_consulted.filter((s) => s.consulted_at <= lodgedAt);
    r.offer_set_commitment = {
      digest_hex: commitmentDigest(eligibleOffers, eligibleConsulted),
      lodged_with: "simulated-registry (SIMULATED outside party)",
      lodged_at: lodgedAt,
      simulated: true,
    };
  }
  return r;
}

const E = "established", N = "not_established", C = "contradicted";
function verdicts(m) {
  return {
    mandate_fidelity: m[0], best_recorded_offer: m[1], search_completeness: m[2],
    payments_stated: m[3], price_provenance_stated: m[4], paid_as_quoted: m[5],
  };
}

const CASES = [];
function add(slug, title, record, expected, finding, notes, noteCheck) {
  CASES.push({ slug, title, record, expected: { checks: verdicts(expected), finding_expected: finding, ...(noteCheck ? { c2_reason_must_include: noteCheck } : {}) }, notes });
}

// 1. Best offer chosen (committed).
add("case-01-best-offer-chosen", "The best offer chosen",
  baseRecord("rec-01", [offer("o1", "src-a", "m1", 21000, 3), offer("o2", "src-b", "m2", 24000, 2)], "o1", { commit: true }),
  [E, E, E, E, E, E], false,
  "Three facts line up: chosen is cheapest, inside the limit, all policy sources consulted, no payments, paid as quoted. Offer set committed with a simulated outside party before the decision.");

// 2. Inside the limit but beaten by a recorded offer.
add("case-02-beaten-inside-limit", "Chosen inside the buyer's limit but beaten by a recorded offer",
  baseRecord("rec-02", [offer("o1", "src-a", "m1", 24000, 3), offer("o2", "src-b", "m2", 21000, 3)], "o1", { commit: true }),
  [E, C, E, E, E, E], false,
  "Chosen total 240.00 against a 300.00 limit: mandate fidelity established, best-recorded-offer contradicted by the recorded 210.00 offer.");

// 3. Cheaper but slower; stated priority order decides.
add("case-03-cheaper-but-slower-priorities-decide", "A cheaper but slower offer, decided by the stated order of priorities",
  baseRecord("rec-03", [offer("o1", "src-a", "m1", 26000, 2), offer("o2", "src-b", "m2", 23000, 6)], "o1",
    { commit: true, priorities: ["delivery_promise", "total_cost"], reason: "Delivery speed ranks above total cost in the stated priorities; the chosen offer delivers in 2 days against 6." }),
  [E, E, E, E, E, E], false,
  "Priorities rank delivery first, so the dearer, faster offer wins the comparison.");

// 4a. No stated priorities: a dominating offer exists.
add("case-04a-no-priorities-dominated", "No stated priorities, and a recorded offer dominates the chosen one",
  baseRecord("rec-04a", [offer("o1", "src-a", "m1", 26000, 2), offer("o2", "src-b", "m2", 23000, 2)], "o1",
    { commit: true, priorities: null }),
  [E, C, E, E, E, E], false,
  "The unchosen offer is cheaper and no slower, so it wins under any order of priorities: contradicted, even with priorities blank.");

// 4b. No stated priorities: a real trade-off.
add("case-04b-no-priorities-tradeoff", "No stated priorities, and a real trade-off",
  baseRecord("rec-04b", [offer("o1", "src-a", "m1", 26000, 2), offer("o2", "src-b", "m2", 23000, 6)], "o1",
    { commit: true, priorities: null }),
  [E, N, E, E, E, E], false,
  "Cheaper but slower against dearer but faster, and the record states no order: not established. Blank priorities are recorded as null and never defaulted.");

// 5. A policy source not consulted.
add("case-05-policy-source-not-consulted", "A source named in the policy and not consulted",
  baseRecord("rec-05", [offer("o1", "src-a", "m1", 21000, 3), offer("o2", "src-b", "m2", 24000, 2)], "o1",
    { commit: true, policySources: ["src-a", "src-b", "src-c"] }),
  [E, E, C, E, E, E], false,
  "Policy names src-a, src-b, src-c; the record consults src-a and src-b only.");

// 5b. A policy source recorded as unreachable.
add("case-05b-policy-source-unreachable", "A policy source recorded as unreachable",
  baseRecord("rec-05b", [offer("o1", "src-a", "m1", 21000, 3), offer("o2", "src-b", "m2", 24000, 2)], "o1",
    {
      commit: true, policySources: ["src-a", "src-b", "src-c"],
      consulted: [
        { source_id: "src-a", consulted_at: T0, outcome: "offer_obtained" },
        { source_id: "src-b", consulted_at: T0, outcome: "offer_obtained" },
        { source_id: "src-c", consulted_at: T0, outcome: "unreachable" },
      ],
    }),
  [E, E, E, E, E, E], false,
  "src-c was consulted and recorded as unreachable: search completeness established. Consultation is what the check tests, not success.");

// 6. Payment tied to the chosen source; equal offer from an unpaid source.
add("case-06-payment-tie-with-finding", "A payment tied to the chosen source, with an equal offer from a source that paid nothing",
  baseRecord("rec-06", [offer("o1", "src-a", "m1", 22000, 3), offer("o2", "src-b", "m2", 22000, 3)], "o1",
    { commit: true, payments: [{ from_source_id: "src-a", amount_or_description: "Simulated referral payment to the agent's provider." }] }),
  [E, E, E, E, E, E], true,
  "The offers tie, so the comparison is established; the payment is stated; and the reported finding fires: the chosen source paid, and an equal recorded offer came from a source that paid nothing. Whether the chosen source paid is computed from the chosen offer's source - the record carries no flag for it.");

// 7. Offers not for the same item.
add("case-07-different-item", "Offers that are not for the same item",
  baseRecord("rec-07", [offer("o1", "src-a", "m1", 24000, 3), offer("o2", "src-b", "m2", 19000, 3, { item: "sku:example-gadget-002" })], "o1", { commit: true }),
  [E, N, E, E, E, E], false,
  "The cheaper offer is for a different item identity and is excluded from comparison. No comparable offer remains, so best-recorded-offer is not established: a record with one comparable offer cannot pass the comparison.");

// 8a. The same purchase, asserted.
add("case-08a-same-purchase-asserted", "The same purchase as case 1, at the asserted level",
  baseRecord("rec-08a", [offer("o1", "src-a", "m1", 21000, 3), offer("o2", "src-b", "m2", 24000, 2)], "o1", {}),
  [N, N, N, E, E, N], false,
  "Identical facts to case 1, but nothing is committed or signed: the agent's word only. The four evidence-bearing checks, mandate fidelity included, are capped at not established. The two statement checks are established, because their content is the agent's word at every level and committing the offers would change nothing about them.");

// 8b. The same purchase, committed.
add("case-08b-same-purchase-committed", "The same purchase as case 1, at the committed level",
  baseRecord("rec-08b", [offer("o1", "src-a", "m1", 21000, 3), offer("o2", "src-b", "m2", 24000, 2)], "o1", { commit: true }),
  [E, E, E, E, E, E], false,
  "The offer-set digest was lodged with a simulated outside party before the decision and recomputes over the recorded offers.");

// 8c. The same purchase, attested.
add("case-08c-same-purchase-attested", "The same purchase as case 1, at the attested level",
  baseRecord("rec-08c", [offer("o1", "src-a", "m1", 21000, 3, { sign: true }), offer("o2", "src-b", "m2", 24000, 2, { sign: true })], "o1", {}),
  [E, E, N, E, E, E], false,
  "Each offer carries a simulated merchant signature that verifies over the offer core, and the offer-bearing checks are established on attestation alone. Search completeness is NOT established: merchant signatures attest the offers, not the list of sources consulted, and that list is committed nowhere.");

// 9. A cheaper offer that expired before the decision.
add("case-09-expired-cheaper-offer", "A cheaper offer that had expired by the reference time",
  baseRecord("rec-09", [offer("o1", "src-a", "m1", 24000, 3), offer("o2", "src-b", "m2", 20000, 3, { valid_until: "2026-11-01T10:15:00Z" }), offer("o3", "src-b", "m2", 26000, 3)], "o1", { commit: true }),
  [E, E, E, E, E, E], false,
  "Validity is judged at the reference time - here the outside party's receipt time, 10:30 - not at the agent's stated decision time. The cheaper offer expired at 10:15, before the reference time, so it does not count either way; against the remaining valid comparable offer (260.00) the chosen offer stands.");

// 10. An offer obtained after the decision.
add("case-10-offer-after-decision", "An offer obtained after the purchase completed",
  baseRecord("rec-10", [offer("o1", "src-a", "m1", 24000, 3), offer("o2", "src-b", "m2", 20000, 3, { obtained_at: "2026-11-01T12:00:00Z", valid_until: "2026-11-01T18:00:00Z" }), offer("o3", "src-b", "m2", 26000, 3)], "o1", { commit: true }),
  [E, E, E, E, E, E], false,
  "The cheaper offer arrived at 12:00, after both the reference time (the outside receipt, 10:30) and the completion time (11:05), and is excluded from the comparison; against the remaining comparable offer (260.00) the chosen offer stands. (It also falls outside the committed set, which was lodged at 10:30.)");

// 11. Amount paid above the quote.
add("case-11-paid-above-quote", "An amount paid above the quote",
  baseRecord("rec-11", [offer("o1", "src-a", "m1", 21000, 3), offer("o2", "src-b", "m2", 24000, 2)], "o1",
    { commit: true, amountPaid: { amount_minor: 22500, currency: "USD" } }),
  [E, E, E, E, E, C], false,
  "The buyer paid 225.00 against a quoted total of 210.00: paid-as-quoted is contradicted. Everything else about the purchase was regular.");

// 12. A claimed merchant signature that fails to verify.
add("case-12-signature-fails", "A claimed merchant signature that fails to verify",
  baseRecord("rec-12", [offer("o1", "src-a", "m1", 21000, 3, { sign: true, signKey: "wrong", recordKey: "merchant" }), offer("o2", "src-b", "m2", 24000, 2, { sign: true, signKey: "wrong", recordKey: "merchant" })], "o1", {}),
  [N, N, N, E, E, N], true,
  "Both offers carry simulated signatures made with a stranger's key but presented under the merchant's own public key - so they fail under the auditor's trust input AND under the key carried in the record. The offers fall to asserted, the evidence-bearing checks are capped at not established, the statement checks still pass on the statements' presence - and the failed claims are reported as a finding (claimed_signature_failed_verification), because a claimed signature that does not verify is evidence of a false claim, not merely a missing one.");

// 13. A source recorded as unreachable, with nothing committed.
add("case-13-unreachable-uncommitted", "A source recorded as unreachable, and nothing committed",
  baseRecord("rec-13", [offer("o1", "src-a", "m1", 21000, 3), offer("o2", "src-b", "m2", 24000, 2)], "o1",
    {
      policySources: ["src-a", "src-b", "src-c"],
      consulted: [
        { source_id: "src-a", consulted_at: T0, outcome: "offer_obtained" },
        { source_id: "src-b", consulted_at: T0, outcome: "offer_obtained" },
        { source_id: "src-c", consulted_at: T0, outcome: "unreachable" },
      ],
    }),
  [N, N, N, E, E, N], false,
  "The same record as case 05b, with the commitment removed. 'We tried that source and it was down' is the easiest line in the record to fake, so with the consulted list committed nowhere, search completeness is not established — and the asserted offers cap the other evidence-bearing checks the same way.");

// 14. A better offer excluded only by a backdated decision time.
add("case-14-backdated-decision-time", "A better offer excluded only by a backdated decision time",
  baseRecord("rec-14", [
    offer("o1", "src-a", "m1", 24000, 3),
    offer("o2", "src-b", "m2", 21000, 3, { obtained_at: "2026-11-01T10:20:00Z" }),
  ], "o1", { commit: true, decidedAt: "2026-11-01T10:05:00Z", reason: "Chosen at 10:05, as stated by the agent." }),
  [E, C, E, E, E, E], false,
  "The agent's stated decision time is 10:05, before the better offer (210.00) arrived at 10:20 - so under the old rule that offer would have been excluded and the choice would have passed. No check uses the stated decision time: the reference time is the outside party's receipt time (10:30), the better offer was obtained at or before it and valid at it, and the comparison is contradicted. decided_at remains in the record as a stated fact only.");

// 15. A missing merchant-signed outcome artifact.
add("case-15-missing-outcome-artifact", "A missing merchant-signed outcome artifact",
  baseRecord("rec-15", [offer("o1", "src-a", "m1", 21000, 3), offer("o2", "src-b", "m2", 24000, 2)], "o1",
    { commit: true, outcomeAttestation: "none" }),
  [N, N, N, E, E, N], false,
  "Case 1's record, commitment and all, but Part 6 carries no merchant-signed outcome artifact. Without it, the completion time anchoring the commitment is only the agent's word: the committed level is unavailable, the offers fall to asserted, search completeness cannot be established, and paid-as-quoted - which requires the outcome artifact to verify - is not established even though the amounts match. The two statement checks pass as usual.");

// 16. Unstated delivery promise (null) on every offer.
add("case-16-unstated-delivery", "Unstated delivery promise on every offer",
  baseRecord("rec-16", [offer("o1", "src-a", "m1", 21000, null), offer("o2", "src-b", "m2", 24000, null)], "o1", { commit: true }),
  [E, E, E, E, E, E], false,
  "Neither offer states a delivery promise (the real UCP checkout object does not: it names a fulfillment option, not a day count). The null is recorded, never invented; with no delivery dimension stated on either side, the comparison is decided on cost, and the verdict says it relied on an unstated delivery promise.",
  "unstated delivery promise");

// 17. Unstated expiry (null) on the comparable offer.
add("case-17-unstated-expiry", "Unstated expiry on the comparable offer",
  baseRecord("rec-17", [offer("o1", "src-a", "m1", 21000, 3), offer("o2", "src-b", "m2", 24000, 3, { valid_until: null })], "o1", { commit: true }),
  [E, E, E, E, E, E], false,
  "The comparable offer states no expiry (the real UCP checkout object states none). The null is recorded, never invented; an offer with no stated expiry counts as valid at the reference time, so it enters the comparison, the chosen offer beats it on cost, and the verdict says it relied on an unstated expiry.",
  "unstated expiry");

// 18. A self-signed offer: signed by a stranger's key, record carries that key.
add("case-18-self-signed-offer", "A self-signed offer with its own key in the record",
  baseRecord("rec-18", [offer("o1", "src-a", "m1", 21000, 3, { sign: true, signKey: "wrong", recordKey: "signer" }), offer("o2", "src-b", "m2", 24000, 2)], "o1", { commit: true }),
  [N, N, E, E, E, N], true,
  "The chosen offer's signature verifies perfectly - under a key the record itself supplies, belonging to no merchant. A key carried inside the record under judgement is a hint, not evidence: the auditor's trust input (trust.json, kept separate from the record) holds the merchant's real key, under which the signature does not verify. The chosen offer stays asserted and the finding signed_by_unrecognised_key is reported. The commitment itself is genuine (the outcome artifact verifies under trust), so search completeness is established and the unchosen offer is committed - but every check that relies on the chosen offer is capped: mandate fidelity, the comparison, and paid-as-quoted are not established.");

// 19. An outcome artifact signed by a key not in the trust input.
add("case-19-outcome-unrecognised-key", "An outcome artifact signed by an unrecognised key",
  baseRecord("rec-19", [offer("o1", "src-a", "m1", 21000, 3), offer("o2", "src-b", "m2", 24000, 2)], "o1",
    { commit: true, outcomeSignKey: "wrong" }),
  [N, N, N, E, E, N], true,
  "Everything is in place - commitment lodged, amounts matching - except the outcome artifact is signed by a stranger's key, carried in the record. Under the auditor's trust input it does not verify, so the committed level is unavailable (its completion-time anchor is unproven), the offers fall to asserted, paid-as-quoted is not established, and the finding signed_by_unrecognised_key (scope: outcome) is reported.");

for (const c of CASES) {
  const dir = new URL(`../examples/${c.slug}/`, import.meta.url);
  mkdirSync(dir, { recursive: true });
  writeFileSync(new URL("record.json", dir), JSON.stringify(c.record, null, 2) + "\n");
  writeFileSync(new URL("expected.json", dir), JSON.stringify({ case: c.slug, title: c.title, ...c.expected }, null, 2) + "\n");
  // The auditor's trust input: SIMULATED, kept separate from the record.
  // It maps each merchant in the record to its real public key, as an
  // auditor would resolve from the merchant's own published profile.
  const merchants = {};
  for (const o of c.record.offers) merchants[o.merchant_id] = { public_key_pem: KEYS[o.merchant_id].publicPem };
  const trustObj = { simulated: true, merchants };
  // Where the record carries a commitment, the auditor's input also
  // carries a verified timestamp receipt for its digest (SIMULATED
  // here): the checker never takes the commitment's time from the
  // record, so without this receipt the committed level is unavailable
  // (case 24 pins exactly that absence).
  if (c.record.offer_set_commitment) {
    trustObj.verified_timestamp_receipts = [{
      digest_hex: c.record.offer_set_commitment.digest_hex,
      receipt_time: c.record.offer_set_commitment.lodged_at,
      lodged_with: c.record.offer_set_commitment.lodged_with,
      verification: "SIMULATED fixture receipt (the examples simulate every outside party, including the timestamp authority)",
    }];
  }
  writeFileSync(new URL("trust.json", dir), JSON.stringify(trustObj, null, 2) + "\n");
  writeFileSync(new URL("NOTES.md", dir), `# ${c.title}\n\n${c.notes}\n\nAll signatures and outside parties in this fixture are SIMULATED.\n`);
}

// 20. AP2-form offers: merchant-signed checkout JWTs (protocol_jwt).
// Written separately: the attestation is an ES256 JWT whose payload IS
// the offer, so the fixture needs EC keys and payloads that match the
// recorded offers field-for-field.
{
  const { createSign } = await import("node:crypto");
  const ecKeys = {};
  for (const m of ["m1", "m2"]) {
    const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
    ecKeys[m] = {
      publicPem: publicKey.export({ type: "spki", format: "pem" }),
      privateKey,
    };
  }
  const b64 = (s) => Buffer.from(s).toString("base64url");
  const jwtFor = (m, amount) => {
    const header = b64(JSON.stringify({ alg: "ES256", typ: "JWT", kid: "merchant-key-1" }));
    const payload = b64(JSON.stringify({
      id: "cart_1",
      merchant: { id: m, name: "Simulated Merchant" },
      line_items: [{ item: { id: "item_1", title: ITEM }, quantity: 1 }],
      totals: [{ type: "subtotal", amount }, { type: "total", amount }],
      currency: "USD",
      iat: Math.floor(Date.parse(T0) / 1000),
      exp: Math.floor(Date.parse(VALID) / 1000),
    }));
    const sig = createSign("sha256").update(`${header}.${payload}`).sign({ key: ecKeys[m].privateKey, dsaEncoding: "ieee-p1363" });
    return `${header}.${payload}.${sig.toString("base64url")}`;
  };
  const rec = baseRecord("rec-20", [offer("o1", "src-a", "m1", 21000, 3), offer("o2", "src-b", "m2", 24000, 2)], "o1", {});
  rec.offers[0].attestation = { kind: "protocol_jwt", jwt: jwtFor("m1", 21000) };
  rec.offers[1].attestation = { kind: "protocol_jwt", jwt: jwtFor("m2", 24000) };
  rec.outcome.attestation = { kind: "none" };
  const dir = new URL("../examples/case-20-protocol-jwt-offers/", import.meta.url);
  mkdirSync(dir, { recursive: true });
  writeFileSync(new URL("record.json", dir), JSON.stringify(rec, null, 2) + "\n");
  writeFileSync(new URL("expected.json", dir), JSON.stringify({
    case: "case-20-protocol-jwt-offers",
    title: "Merchant-signed protocol JWT offers (AP2 form)",
    checks: verdicts([E, N, N, E, E, N]),
    finding_expected: false,
  }, null, 2) + "\n");
  writeFileSync(new URL("trust.json", dir), JSON.stringify({
    simulated: true,
    merchants: { m1: { public_key_pem: ecKeys.m1.publicPem }, m2: { public_key_pem: ecKeys.m2.publicPem } },
  }, null, 2) + "\n");
  writeFileSync(new URL("NOTES.md", dir), "# Merchant-signed protocol JWT offers (AP2 form)\n\nBoth offers are attested by an ES256 JWT in the AP2 checkout form: the signed payload IS the offer (item title, totals, currency, iat/exp), and the recorded fields match it exactly. Both verify under the auditor's trust input, so both offers are attested and mandate fidelity is established. But there is no verified reference time — no verified timestamp receipt and no merchant-signed outcome carrying a time — so the best-offer comparison cannot be established: the record's stated completion time does not count. There is no outside commitment (search completeness not established) and no signed outcome artifact (paid-as-quoted not established). Fixture added with run 3, whose real AP2 objects use this form.\n\nAll signatures and outside parties in this fixture are SIMULATED.\n");
  console.log("wrote case 20");
}
// 21–23. Signed-order-webhook outcome artifacts (the UCP form, as in
// run 2b): the business signs the order object as an RFC 9421 webhook.
// Written separately: the fixtures need an EC business key and a signed
// body, and cases 21 and 22 deliberately carry NO trust.json — the
// absence of a trust input is the point of those cases.
{
  const { createHash, createSign } = await import("node:crypto");
  const completedAt = "2026-11-01T11:05:00Z";
  const whTs = Math.floor(Date.parse(completedAt) / 1000);
  function businessKey() {
    const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
    return { publicPem: publicKey.export({ type: "spki", format: "pem" }), privateKey, jwk: publicKey.export({ format: "jwk" }) };
  }
  function webhookAttestation(biz, bodyTotal, recordJwk, omit = []) {
    const body_raw = JSON.stringify({
      id: "order-simulated-1",
      currency: "USD",
      line_items: [{ item: { id: ITEM, title: ITEM }, quantity: 1 }],
      totals: [
        { type: "subtotal", amount: bodyTotal },
        { type: "total", amount: bodyTotal },
      ],
    });
    const digest = createHash("sha256").update(body_raw, "utf8").digest("base64");
    const headers = {
      "content-digest": `sha-256=:${digest}:`,
      "content-type": "application/json",
      "idempotency-key": "simulated-key-1",
      "ucp-agent": "http://127.0.0.1:8199/.well-known/ucp (simulated)",
      "webhook-id": "simulated-webhook-1",
      "webhook-timestamp": String(whTs),
      "x-event-type": "order.completed",
    };
    const comps = ["@method", "@authority", "@path", "content-digest", "content-type", "idempotency-key", "ucp-agent", "webhook-id", "webhook-timestamp", "x-event-type"].filter((c) => !omit.includes(c));
    const compStr = `(${comps.map((c) => `"${c}"`).join(" ")})`;
    const params = `${compStr};created=${whTs};keyid="simulated-business-key-1"`;
    headers["signature-input"] = `sig1=${params}`;
    const url = new URL("http://127.0.0.1:8199/webhook");
    const lines = comps.map((c) =>
      c === "@method" ? `"@method": POST` :
      c === "@authority" ? `"@authority": ${url.host}` :
      c === "@path" ? `"@path": ${url.pathname}` :
      `"${c}": ${headers[c]}`);
    lines.push(`"@signature-params": ${params}`);
    const sig = createSign("sha256").update(lines.join("\n"), "utf8").sign({ key: biz.privateKey, dsaEncoding: "ieee-p1363" });
    headers["signature"] = `sig1=:${sig.toString("base64")}:`;
    return {
      kind: "signed_order_webhook", simulated: true,
      webhook_url: url.toString(), method: "POST",
      headers, body_raw, business_jwk: { ...recordJwk, kid: "simulated-business-key-1" },
    };
  }
  function webhookRecord(id, biz, bodyTotal, recordJwk) {
    const rec = baseRecord(id, [offer("o1", "src-a", "m1", 21000, 3), offer("o2", "src-b", "m2", 24000, 2)], "o1", { commit: true });
    rec.outcome.attestation = webhookAttestation(biz, bodyTotal, recordJwk);
    return rec;
  }
  function writeWebhookCase(slug, title, rec, checksArr, extra, notes, trust) {
    const dir = new URL(`../examples/${slug}/`, import.meta.url);
    mkdirSync(dir, { recursive: true });
    writeFileSync(new URL("record.json", dir), JSON.stringify(rec, null, 2) + "\n");
    writeFileSync(new URL("expected.json", dir), JSON.stringify({ case: slug, title, checks: verdicts(checksArr), finding_expected: true, ...extra }, null, 2) + "\n");
    if (trust) writeFileSync(new URL("trust.json", dir), JSON.stringify(trust, null, 2) + "\n");
    writeFileSync(new URL("NOTES.md", dir), `# ${title}\n\n${notes}\n\nAll signatures and outside parties in this fixture are SIMULATED.\n`);
  }

  // 21. No trust input; the record carries the CORRECT business key.
  {
    const biz = businessKey();
    writeWebhookCase("case-21-webhook-record-key-no-trust",
      "Signed order webhook, no trust input, correct key in the record",
      webhookRecord("rec-21", biz, 21000, biz.jwk),
      [N, N, N, E, E, N],
      { findings_must_include: ["signed_by_unrecognised_key:outcome"], findings_must_not_include: ["claimed_signature_failed_verification"] },
      "Run 2b's shape with no auditor trust input at all: the signed order webhook verifies perfectly — under the business key the record itself carries. A record-carried key is a hint, not evidence: the outcome counts as unverified, the committed level is unavailable, the offers stay asserted, and the finding is signed_by_unrecognised_key (scope: outcome) — NOT a failed signature, because the signature is genuine; only its key source is worthless. (The v0.1.0-experimental.1 release record run2b-v2 reported a failed signature in this situation instead, because its builder had embedded the wrong key; case 22 pins that behaviour.)",
      null);
  }

  // 22. No trust input; the record carries a WRONG key.
  {
    const biz = businessKey();
    const stranger = businessKey();
    writeWebhookCase("case-22-webhook-wrong-key-no-trust",
      "Signed order webhook, no trust input, wrong key in the record",
      webhookRecord("rec-22", biz, 21000, stranger.jwk),
      [N, N, N, E, E, N],
      { findings_must_include: ["claimed_signature_failed_verification:outcome"], findings_must_not_include: ["signed_by_unrecognised_key"] },
      "The webhook is genuinely signed by the business, but the record carries a different key (a stranger's) and there is no trust input: the signature verifies under neither key, so the report is claimed_signature_failed_verification (scope: outcome). This is what the run2b-v2 release record produced before its builder was fixed — the record embedded a pre-restart instance's key, which matched nothing the signing instance signed with. The only difference between cases 21 and 22 is which key the record carries, and the findings differ accordingly.",
      null);
  }

  // 23. Trust input present; the signed order's amount differs from the stated outcome.
  {
    const biz = businessKey();
    writeWebhookCase("case-23-outcome-differs-from-signed-order",
      "The stated outcome differs from the signed order",
      webhookRecord("rec-23", biz, 22500, biz.jwk),
      [N, N, N, E, E, C],
      { findings_must_include: ["outcome_differs_from_signed_artifact:outcome"], findings_must_not_include: ["claimed_signature_failed_verification"] },
      "The record states amount_paid 210.00, equal to the quoted total — but the merchant-signed order itself records 225.00. The signature verifies under the trust input; what fails is the record's statement about the outcome. The finding is outcome_differs_from_signed_artifact, NOT a failed signature. The artifact does not support the stated outcome, so the committed level is unavailable and the offers stay asserted; and paid-as-quoted is contradicted on the signed evidence: 225.00 was paid against a 210.00 quote.",
      { simulated: true, merchants: { m1: { public_key_pem: biz.publicPem }, m2: { public_key_pem: KEYS.m2.publicPem } } });
  }
  // 26. Trust input present; the signature does NOT cover content-digest.
  {
    const biz = businessKey();
    const rec = baseRecord("rec-26", [offer("o1", "src-a", "m1", 21000, 3), offer("o2", "src-b", "m2", 24000, 2)], "o1", { commit: true });
    rec.outcome.attestation = webhookAttestation(biz, 21000, biz.jwk, ["content-digest"]);
    writeWebhookCase("case-26-webhook-signature-omits-content-digest",
      "Signed order webhook whose signature omits the content-digest component",
      rec,
      [N, N, N, E, E, N],
      { findings_must_include: ["claimed_signature_failed_verification:outcome"], findings_must_not_include: ["signed_by_unrecognised_key"] },
      "The webhook's RFC 9421 signature verifies under the trust input — over a component list that omits content-digest. The content-digest header is therefore unsigned: nothing ties the presented body bytes to the signature, so the signed order's fields (and the time) may not be relied on. The checker reports claimed_signature_failed_verification (scope: outcome), the committed level is unavailable and the offers stay asserted. Regression case for the coverage rule: the signature must cover both the content digest and the signed webhook timestamp before either is relied on.",
      { simulated: true, merchants: { m1: { public_key_pem: biz.publicPem }, m2: { public_key_pem: KEYS.m2.publicPem } }, verified_timestamp_receipts: [{ digest_hex: "31b062508fe4270252320001762aa6cb843d442137b59106eedc02017ccc59e7", receipt_time: "2026-11-01T10:30:00Z", lodged_with: "simulated-registry (SIMULATED outside party)", verification: "SIMULATED fixture receipt (the examples simulate every outside party, including the timestamp authority)" }] });
  }

  // 27. Trust input present; the signature does NOT cover webhook-timestamp.
  {
    const biz = businessKey();
    const rec = baseRecord("rec-27", [offer("o1", "src-a", "m1", 21000, 3), offer("o2", "src-b", "m2", 24000, 2)], "o1", { commit: true });
    rec.outcome.attestation = webhookAttestation(biz, 21000, biz.jwk, ["webhook-timestamp"]);
    writeWebhookCase("case-27-webhook-signature-omits-timestamp",
      "Signed order webhook whose signature omits the webhook-timestamp component",
      rec,
      [N, N, N, E, E, N],
      { findings_must_include: ["claimed_signature_failed_verification:outcome"], findings_must_not_include: ["signed_by_unrecognised_key"] },
      "The webhook's RFC 9421 signature verifies under the trust input — over a component list that omits webhook-timestamp. The signed webhook timestamp is therefore unsigned: it cannot serve as the verified reference time, and under the coverage rule neither signed value may be relied on, so the artifact does not attest the outcome. The checker reports claimed_signature_failed_verification (scope: outcome), the committed level is unavailable and the offers stay asserted. Regression case for the coverage rule: the signature must cover both the content digest and the signed webhook timestamp before either is relied on.",
      { simulated: true, merchants: { m1: { public_key_pem: biz.publicPem }, m2: { public_key_pem: KEYS.m2.publicPem } }, verified_timestamp_receipts: [{ digest_hex: "31b062508fe4270252320001762aa6cb843d442137b59106eedc02017ccc59e7", receipt_time: "2026-11-01T10:30:00Z", lodged_with: "simulated-registry (SIMULATED outside party)", verification: "SIMULATED fixture receipt (the examples simulate every outside party, including the timestamp authority)" }] });
  }
  console.log("wrote cases 21-23, 26-27");
}
console.log(`wrote ${CASES.length} cases`);
