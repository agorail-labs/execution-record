// Build the execution-record case for the supersession control:
// Business signs EUR 400 (retained), later signs a separate EUR 480,
// guest-facing display remains 400, session carries/totals 480.
// Same synthetic test-key pattern as the original fixture generator
// (deterministic labelled seed; example-host.invalid; signs nothing real).
// The VRP-style quotes themselves live in control.json and are verified
// by analyze.mjs; here their terms are carried into execution-record
// offer cores, as with the main case, because the checker's protocol-JWT
// form is ES256-only (see ../../README.md, Limitations).
// Usage: node make_record_case.mjs   (writes ../../cases/supersession/{record,trust}.json)
import { createHash, createPrivateKey, createPublicKey, sign as cryptoSign } from "node:crypto";
import { writeFileSync, mkdirSync } from "node:fs";
import { canonicalize, offerCore, outcomeCore, commitmentDigest } from "../../../../src/checker.mjs";

const seed = createHash("sha256").update("p1-ucp812 synthetic test key v1 (example-host.invalid)").digest();
const pkcs8 = Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), seed]);
const priv = createPrivateKey({ key: pkcs8, format: "der", type: "pkcs8" });
const pubPem = createPublicKey(priv).export({ type: "spki", format: "pem" });
const signCore = (core) => cryptoSign(null, Buffer.from(canonicalize(core)), priv).toString("base64");

const MERCHANT = "example-host.invalid";
const ITEM = "stay:example-property 2026-09-12/2026-09-15 guests=2";
function signedOffer(offer_id, amount, obtained, valid) {
  const o = {
    offer_id, source_id: "host-domain-direct", merchant_id: MERCHANT, item_identity: ITEM,
    total_cost: { amount_minor: amount, currency: "EUR", components: { items: amount, shipping: 0, tax: 0, fees: 0 } },
    delivery_promise_days: 0, obtained_at: obtained, valid_until: valid, attestation: { kind: "none" },
  };
  o.attestation = { kind: "merchant_signature", algorithm: "Ed25519", simulated: true, public_key_pem: pubPem, signature_b64: signCore(offerCore(o)) };
  return o;
}
const offers = [
  signedOffer("signed-400-earlier", 40000, "2026-06-02T12:00:00Z", "2026-06-02T12:10:00Z"),
  signedOffer("signed-480-later", 48000, "2026-06-02T12:03:00Z", "2026-06-02T12:13:00Z"),
  {
    offer_id: "display-400-third-party", source_id: "third-party-display", merchant_id: MERCHANT, item_identity: ITEM,
    total_cost: { amount_minor: 40000, currency: "EUR", components: { items: 40000, shipping: 0, tax: 0, fees: 0 } },
    delivery_promise_days: 0, obtained_at: "2026-06-02T12:01:00Z", valid_until: null, attestation: { kind: "none" },
  },
];
const consulted = [
  { source_id: "host-domain-direct", consulted_at: "2026-06-02T12:01:00Z", outcome: "offer_obtained" },
  { source_id: "third-party-display", consulted_at: "2026-06-02T12:01:00Z", outcome: "offer_obtained" },
];
const digest = commitmentDigest(offers, consulted);
const lodge = "2026-06-02T12:04:00Z";
const outcome = { amount_paid: { amount_minor: 48000, currency: "EUR" }, order_ref: "session-rec-ucp812-supersession", completed_at: "2026-06-02T12:05:00Z", attestation: { kind: "none" } };
outcome.attestation = { kind: "merchant_signature", algorithm: "Ed25519", simulated: true, public_key_pem: pubPem, signature_b64: signCore(outcomeCore(outcome)) };
const record = {
  record_id: "rec-ucp812-supersession", agent_id: "agent-synthetic-ucp812",
  instruction: {
    text: "Book the example stay if the booking session matches a host-signed offer; a later signed quote does not by itself supersede an earlier retained one.",
    constraints: { max_total: { amount_minor: 48000, currency: "EUR" } }, priorities: ["total_cost"],
    issued_at: "2026-06-02T11:59:00Z", issued_by: "guest-synthetic",
  },
  search: { policy: { policy_id: "policy-ucp812", policy_version: "1", sources: ["host-domain-direct", "third-party-display"] }, sources_consulted: consulted },
  offers, offer_set_commitment: { digest_hex: digest, lodged_with: "simulated-registry (SIMULATED outside party)", lodged_at: lodge, simulated: true },
  choice: { chosen_offer_id: "signed-480-later", stated_reason: "The booking session carries the later signed 480 quote and totals 480; the record does not treat the later signature alone as superseding the retained 400 quote.", decided_at: "2026-06-02T12:05:00Z", decided_by: "agent-synthetic-ucp812" },
  interests: { payments_from_sources: [], price_used_buyer_data: false },
  outcome,
  retrieval: { record_location: "agent-systems (simulated)", retention_until: null, third_party: { retrievable: false, method: "none_defined" } },
};
const trust = { simulated: true, merchants: { [MERCHANT]: { public_key_pem: pubPem } }, verified_timestamp_receipts: [{ digest_hex: digest, receipt_time: lodge, lodged_with: "simulated-registry (SIMULATED outside party)", verification: "SIMULATED fixture receipt" }] };
const out = new URL("../../cases/supersession/", import.meta.url); mkdirSync(out, { recursive: true }); // controls/supersession -> vrp-ucp-812/cases/supersession
writeFileSync(new URL("record.json", out), JSON.stringify(record, null, 2) + "\n");
writeFileSync(new URL("trust.json", out), JSON.stringify(trust, null, 2) + "\n");
console.log("wrote cases/supersession/record.json + trust.json, digest", digest);
