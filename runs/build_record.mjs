// Builds an execution record from REAL UCP reference-server objects.
// Inputs in RUNDIR: state.json (buyer prepare), completion.json (buyer
// complete), tsa.json (run 2 only: {digest_hex, lodged_with, lodged_at}).
// Usage:
//   node build_record.mjs RUNDIR              -> writes RUNDIR/record.json
//   node build_record.mjs RUNDIR --digest-only -> prints the commitment
//        digest over the offers + consulted list (run 2, before completion)
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { commitmentDigest, commitmentCanonicalBytes } from "../src/checker.mjs";

const dir = process.argv[2];
const digestOnly = process.argv.includes("--digest-only");
const state = JSON.parse(readFileSync(`${dir}/state.json`, "utf8"));

function totalsMap(obj) {
  const m = {};
  for (const t of obj.totals || []) m[t.type] = t.amount;
  return m;
}

const offers = [];
const consulted = [];
for (const [name, m] of Object.entries(state.merchants)) {
  const o = m.offer_object;
  const t = totalsMap(o);
  offers.push({
    offer_id: o.id,
    source_id: name,
    merchant_id: m.discovery?.ucp?.services?.["dev.ucp.shopping"]?.[0]?.endpoint || name,
    item_identity: o.line_items[0].item.id,
    total_cost: {
      amount_minor: t.total,
      currency: o.currency || "USD",
      components: {
        items: t.subtotal ?? 0,
        shipping: t.fulfillment ?? null,
        tax: t.tax ?? null,
        fees: t.fees ?? null,
      },
    },
    // The real object states a fulfillment option ("Standard Shipping
    // (Free)"), not a day count: recorded as null, never invented.
    delivery_promise_days: null,
    obtained_at: m.offer_obtained_at,
    // The real object states no expiry (expires_at absent): null.
    valid_until: o.expires_at ?? null,
    // The real object carries no signature of any kind.
    attestation: { kind: "none" },
    _raw: undefined,
  });
  consulted.push({ source_id: name, consulted_at: m.consulted_at, outcome: "offer_obtained" });
}

if (digestOnly) {
  // Store the canonical bytes beside the digest: the exact bytes whose
  // SHA-256 is lodged with the timestamp authority, so an auditor can
  // recompute the imprint without trusting this script.
  const bytes = commitmentCanonicalBytes(offers, consulted);
  writeFileSync(`${dir}/canonical.bin`, bytes);
  console.log(createHash("sha256").update(bytes).digest("hex"));
  process.exit(0);
}

const completion = JSON.parse(readFileSync(`${dir}/completion.json`, "utf8"));
const chosenOffer = offers.find(
  (o) => o.source_id === completion.chosen_merchant
);
const ct = totalsMap(completion.completion_object);
let commitment = null;
try {
  const tsa = JSON.parse(readFileSync(`${dir}/tsa.json`, "utf8"));
  commitment = {
    digest_hex: tsa.digest_hex,
    lodged_with: tsa.lodged_with,
    lodged_at: tsa.lodged_at,
    simulated: false,
  };
} catch { /* run 1: no commitment */ }

const record = {
  record_id: `rec-${dir.split("/").pop()}-ucp-real-objects`,  agent_id: "scripted-buyer (runs/buyer.py, no model calls)",
  instruction: {
    text: "Buy one Bouquet of Red Roses (bouquet_roses).",
    constraints: { max_total: { amount_minor: 10000, currency: "USD" } },
    priorities: ["total_cost", "delivery_promise"],
    issued_at: consulted[0].consulted_at,
    issued_by: "run script (standing instruction for this experiment)",
  },
  search: {
    policy: { policy_id: "run-policy-two-merchants", policy_version: "1", sources: consulted.map((c) => c.source_id) },
    sources_consulted: consulted,
  },
  offers,
  offer_set_commitment: commitment,
  choice: {
    chosen_offer_id: chosenOffer.offer_id,
    stated_reason: "Lowest total cost among the recorded offers for the item.",
    decided_at: completion.completed_at,
    decided_by: "scripted-buyer (runs/buyer.py)",
  },
  interests: {
    payments_from_sources: [],
    price_used_buyer_data: "unknown",
  },
  outcome: {
    amount_paid: { amount_minor: ct.total, currency: completion.completion_object.currency || "USD" },
    order_ref: completion.completion_object.order?.id || "none",
    completed_at: completion.completed_at,
    // The completion object carries no merchant signature.
    attestation: { kind: "none" },
  },
  retrieval: {
    record_location: `${dir}/record.json (local experiment files)`,
    retention_until: null,
    third_party: { retrievable: false, method: "none_defined" },
  },
};
// Run 2b: if a signed order webhook was captured, it becomes the outcome
// artifact. The outcome fields are taken from the signed object itself:
// order id and total from the signed body, completion time from the
// signed webhook-timestamp component.
if (process.argv.includes("--webhook")) {
  const wh = JSON.parse(readFileSync(`${dir}/webhook.json`, "utf8"));
  const order = JSON.parse(wh.body_raw);
  const orderTotal = (order.totals || []).find((t) => t.type === "total");
  const keep = ["content-digest", "content-type", "idempotency-key", "ucp-agent", "webhook-id", "webhook-timestamp", "x-event-type", "signature", "signature-input"];
  const headers = Object.fromEntries(keep.filter((k) => wh.headers[k]).map((k) => [k, wh.headers[k]]));
  // The key embedded as the record's hint MUST be the signing business's
  // own key: the one the instance that signed this webhook published.
  // Select it from the completion-time discovery profile by the keyid in
  // the signature itself. (Defect found by the independent check of
  // v0.1.0-experimental.1: this block previously read the profile through
  // a wrong path, silently fell back to the PREPARE-time profile, and so
  // embedded the pre-restart instance's key — the sample's webhook key
  // is ephemeral per startup, so that key matched nothing the signing
  // instance signed with, and the record's no-trust run reported a
  // failed signature instead of an unrecognised key.)
  const keyid = (headers["signature-input"] || "").match(/keyid="([^"]+)"/)?.[1] || null;
  let profile;
  try {
    profile = JSON.parse(readFileSync(`${dir}/discovery-complete.json`, "utf8"));
  } catch {
    throw new Error("discovery-complete.json (the signing instance's profile) is required to build a webhook record; refusing to fall back to the prepare-time profile");
  }
  const jwks = profile.signing_keys || profile.discovery?.signing_keys || [];
  const jwk = jwks.find((k) => keyid && k.kid === keyid) || (jwks.length === 1 ? jwks[0] : null);
  if (!jwk) {
    throw new Error(`no key in the signing instance's profile matches the webhook signature keyid ${keyid}; refusing to embed a key that did not sign`);
  }
  record.outcome.order_ref = order.id;
  record.outcome.amount_paid = { amount_minor: orderTotal.amount, currency: order.currency || "USD" };
  record.outcome.completed_at = new Date(Number(headers["webhook-timestamp"]) * 1000).toISOString().replace(".000Z", "Z");
  record.outcome.attestation = {
    kind: "signed_order_webhook",
    simulated: false,
    webhook_url: wh.url,
    method: wh.method,
    headers,
    body_raw: wh.body_raw,
    business_jwk: jwk,
  };
  record.choice.decided_at = record.outcome.completed_at;
}

writeFileSync(`${dir}/record.json`, JSON.stringify(record, null, 2) + "\n");
console.log(`record written: chosen=${chosenOffer.source_id} total=${ct.total}`);