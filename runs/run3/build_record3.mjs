// Builds an execution record from REAL AP2 sample objects (run 3).
// Inputs in REPDIR: buyer/checkout-merchant-{a,b}.json (the ap2.checkout
// artifacts incl. the merchant-signed JWTs), buyer/receipt.json,
// buyer/trace.json, and each merchant's persisted signing key at
// db-a|db-b/merchant_signing_key.pem (the merchant generates and
// persists it at its configured MERCHANT_SIGNING_KEY_PATH; the auditor's
// trust input is the public half of that file — in the sample family
// this is the merchant's key publication: the MCP variant writes the
// same key's public half as a JWK to the shared TEMP_DB).
// Usage: node build_record3.mjs REPDIR -> record.json + trust.json
import { createPrivateKey, createPublicKey } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const dir = process.argv[2];
const B = `${dir}/buyer`;
const trace = JSON.parse(readFileSync(`${B}/trace.json`, "utf8"));
const at = (step, merchant) => (trace.find((e) => e.step === step && (!merchant || e.merchant === merchant)) || {}).t;
const choice = trace.find((e) => e.step === "choice") || {};
const receipt = JSON.parse(readFileSync(`${B}/receipt.json`, "utf8"));

const offers = [];
const consulted = [];
const trust = { merchants: {} };
for (const label of ["merchant-a", "merchant-b"]) {
  const co = JSON.parse(readFileSync(`${B}/checkout-${label}.json`, "utf8"));
  const [h, p] = co.checkout_jwt.split(".");
  const payload = JSON.parse(Buffer.from(p, "base64url").toString("utf8"));
  const totals = {}; for (const t of payload.totals || []) totals[t.type] = t.amount;
  offers.push({
    offer_id: `${label}:${payload.id}`,
    source_id: label,
    merchant_id: label,
    item_identity: payload.line_items[0].item.title,
    total_cost: {
      amount_minor: totals.total,
      currency: payload.currency || "USD",
      components: { items: totals.subtotal ?? totals.total, shipping: null, tax: null, fees: null },
    },
    // The AP2 checkout states no delivery promise: null, never invented.
    delivery_promise_days: null,
    obtained_at: co.received_at,
    valid_until: new Date(payload.exp * 1000).toISOString().replace(".000Z", "Z"),
    attestation: { kind: "protocol_jwt", jwt: co.checkout_jwt },
  });
  consulted.push({ source_id: label, consulted_at: at("search", label), outcome: "offer_obtained" });
  const dbDir = label === "merchant-a" ? "db-a" : "db-b";
  const privPem = readFileSync(`${dir}/${dbDir}/merchant_signing_key.pem`, "utf8");
  trust.merchants[label] = {
    public_key_pem: createPublicKey(createPrivateKey(privPem)).export({ type: "spki", format: "pem" }),
  };
}

const chosenOffer = offers.find((o) => o.source_id === choice.chosen);
const record = {
  record_id: `rec-${dir.split("/").pop()}-ap2-real-objects`,
  agent_id: "scripted-buyer (runs/run3/buyer3.py; the buyer makes no model calls — the sample agents do)",
  instruction: {
    text: "Buy one bouquet of red roses.",
    constraints: { max_total: { amount_minor: 20000, currency: chosenOffer.total_cost.currency } },
    priorities: ["total_cost", "delivery_promise"],
    issued_at: consulted[0].consulted_at,
    issued_by: "run script (standing instruction for this experiment)",
  },
  search: {
    policy: { policy_id: "run3-policy-two-ap2-merchants", policy_version: "1", sources: consulted.map((c) => c.source_id) },
    sources_consulted: consulted,
  },
  offers,
  offer_set_commitment: null,
  choice: {
    chosen_offer_id: chosenOffer.offer_id,
    stated_reason: "Lowest total cost among the recorded offers for the item.",
    decided_at: choice.t,
    decided_by: "scripted-buyer (runs/run3/buyer3.py)",
  },
  interests: { payments_from_sources: [], price_used_buyer_data: "unknown" },
  outcome: {
    amount_paid: { amount_minor: chosenOffer.total_cost.amount_minor, currency: chosenOffer.total_cost.currency },
    order_ref: receipt.payment_id,
    completed_at: new Date(receipt.iat * 1000).toISOString().replace(".000Z", "Z"),
    // The AP2 PaymentReceipt is an unsigned model: no signed outcome artifact.
    attestation: { kind: "none" },
  },
  retrieval: {
    record_location: `${dir}/record.json (local experiment files)`,
    retention_until: null,
    third_party: { retrievable: false, method: "none_defined" },
  },
};
writeFileSync(`${dir}/record.json`, JSON.stringify(record, null, 2) + "\n");
writeFileSync(`${dir}/trust.json`, JSON.stringify({
  note: "Auditor trust input for run 3: each merchant's public key, taken from the public half of the signing key the merchant itself generated and persisted at its configured key path. Resolved by the auditor, NOT carried in the record.",
  ...trust,
}, null, 2) + "\n");
console.log(`record written: chosen=${choice.chosen} total=${chosenOffer.total_cost.amount_minor}`);
