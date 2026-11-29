// Builds the execution record for run 4 (ACP) from state.json, in the
// same record shape as runs/build_record.mjs.
import { readFileSync, writeFileSync } from "node:fs";

const RUN = process.env.RUN_DIR || new URL(".", import.meta.url).pathname.replace(/\/$/, "");
const state = JSON.parse(readFileSync(`${RUN}/state.json`, "utf8"));
const now = new Date().toISOString().replace(/\.\d+Z$/, "Z");
const SRC = { "merchant-a": "src-a", "merchant-b": "src-b" };
const consulted = Object.keys(state.merchants).map((name) => ({
  source_id: SRC[name], consulted_at: now, outcome: "offer_received",
}));

const offers = Object.entries(state.merchants).map(([name, m]) => {
  const s = m.offer_object;
  const t = Object.fromEntries((s.totals ?? []).map((x) => [x.type, x.amount]));
  return {
    offer_id: s.id,
    source_id: SRC[name],
    merchant_id: m.endpoint,
    item_identity: s.line_items?.[0]?.item?.id ?? "bouquet_roses",
    total_cost: {
      amount_minor: t.total,
      currency: (s.currency || "usd").toUpperCase(),
      components: {
        items: t.subtotal ?? null,
        shipping: t.fulfillment ?? t.shipping ?? null,
        tax: t.tax ?? null,
        fees: t.fees ?? null,
      },
    },
    // The session states fulfillment options but no delivery day count.
    delivery_promise_days: null,
    obtained_at: now,
    // The ACP response object carries no expires_at (the server keeps
    // expiry internally): unstated expiry, recorded null.
    valid_until: s.expires_at ?? null,
    attestation: { kind: "none" },
  };
});
const chosenOffer = offers.find((o) => o.offer_id === state.completion.id) ?? offers[1];
const record = {
  record_id: "rec-run4-acp-real-objects",
  agent_id: "scripted-buyer (runs/run4/buyer4.mjs, no model calls)",
  instruction: {
    text: "Buy one Bouquet of red roses (one dozen) (bouquet_roses).",
    constraints: { max_total: { amount_minor: 10000, currency: "USD" } },
    priorities: ["total_cost", "delivery_promise"],
    issued_at: now,
    issued_by: "run script (standing instruction for this experiment)",
  },
  search: {
    policy: { policy_id: "run-policy-two-merchants", policy_version: "1", sources: consulted.map((c) => c.source_id) },
    sources_consulted: consulted,
  },
  offers,
  offer_set_commitment: null,
  choice: {
    chosen_offer_id: chosenOffer.offer_id,
    stated_reason: "Lowest total cost among the recorded offers for the item.",
    decided_at: now,
    decided_by: "scripted-buyer (runs/run4/buyer4.mjs)",
  },
  interests: {
    payments_from_sources: [],
    price_used_buyer_data: "unknown",
  },
  outcome: {
    amount_paid: { amount_minor: chosenOffer.total_cost.amount_minor, currency: chosenOffer.total_cost.currency },
    order_ref: state.completion.order?.id || "none",
    completed_at: now,
    // The completed session carries no merchant signature. A signed
    // order webhook WAS captured (see state.json) but its signature is
    // HMAC under a shared secret: not verifiable by a third party from
    // a published key, so it is not an outcome artifact here.
    attestation: { kind: "none" },
  },
  retrieval: {
    record_location: `${RUN}/record.json (local experiment files)`,
    retention_until: null,
    third_party: { retrievable: false, method: "none_defined" },
  },
};
writeFileSync(`${RUN}/record.json`, JSON.stringify(record, null, 2) + "\n");
console.log("record written: chosen =", chosenOffer.merchant_id, "total =", chosenOffer.total_cost.amount_minor);
