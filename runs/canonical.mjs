// Writes the exact canonical bytes the commitment digest covers, for a
// run directory (used to verify the TSA token with openssl).
import { readFileSync, writeFileSync } from "node:fs";
import { canonicalize, offerCore, commitmentDigest } from "../src/checker.mjs";
const dir = process.argv[2];
const state = JSON.parse(readFileSync(`${dir}/state.json`, "utf8"));
const offers = [], consulted = [];
for (const [name, m] of Object.entries(state.merchants)) {
  const o = m.offer_object; const t = {};
  for (const x of o.totals || []) t[x.type] = x.amount;
  offers.push({ offer_id: o.id, source_id: name, merchant_id: m.discovery?.ucp?.services?.["dev.ucp.shopping"]?.[0]?.endpoint || name, item_identity: o.line_items[0].item.id, total_cost: { amount_minor: t.total, currency: o.currency || "USD", components: { items: t.subtotal ?? 0, shipping: t.fulfillment ?? 0, tax: t.tax ?? 0, fees: t.fees ?? 0 } }, delivery_promise_days: null, obtained_at: m.offer_obtained_at, valid_until: o.expires_at ?? null, attestation: { kind: "none" } });
  consulted.push({ source_id: name, consulted_at: m.consulted_at, outcome: "offer_obtained" });
}
writeFileSync(`${dir}/canonical.bin`, canonicalize({ offers: offers.map(offerCore), sources_consulted: consulted }));
console.log(commitmentDigest(offers, consulted));
