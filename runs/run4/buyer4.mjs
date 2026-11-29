// Run 4 buyer (Node standard library only): opens an ACP checkout
// session at each merchant for the same product, keeps both session
// objects, completes the cheaper one with the mock payment provider,
// and receives the merchant's signed order webhook on loopback.
import http from "node:http";
import { writeFileSync } from "node:fs";

const RUN = process.env.RUN_DIR;
const PORTS = { "merchant-a": 8381 - 80, "merchant-b": 8382 - 80 }; // 8301, 8302
const HOOK_PORT = 8381;

function call(port, method, path, body) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const req = http.request(
      { host: "127.0.0.1", port, path, method,
        headers: { "Content-Type": "application/json", "API-Version": "2026-04-17", Authorization: `Bearer ${process.env.ACP_BEARER_TOKEN}`, ...(method === "POST" ? { "Idempotency-Key": `run4-${Date.now()}-${Math.random().toString(36).slice(2)}` } : {}),
                   ...(data ? { "Content-Length": Buffer.byteLength(data) } : {}) } },
      (res) => { let b = ""; res.on("data", (c) => (b += c));
                 res.on("end", () => resolve({ status: res.statusCode, body: b })); });
    req.on("error", reject);
    if (data) req.write(data);
    req.end();
  });
}

const webhooks = [];
const hookServer = http.createServer((req, res) => {
  let b = "";
  req.on("data", (c) => (b += c));
  req.on("end", () => {
    webhooks.push({ headers: req.headers, raw_body: b });
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end("{}");
  });
});
await new Promise((r) => hookServer.listen(HOOK_PORT, "127.0.0.1", r));

const out = { merchants: {} };
for (const [name, port] of Object.entries(PORTS)) {
  const created = await call(port, "POST", "/checkout_sessions",
    { items: [{ id: "bouquet_roses", quantity: 1 }] });
  if (created.status >= 300) throw new Error(`${name} create failed: ${created.status} ${created.body}`);
  out.merchants[name] = { endpoint: `http://127.0.0.1:${port}`, offer_object: JSON.parse(created.body) };
  console.log(name, "session", out.merchants[name].offer_object.id,
              out.merchants[name].offer_object.status,
              JSON.stringify(out.merchants[name].offer_object.totals));
}
const total = (m) => m.offer_object.totals.find((t) => t.type === "total").amount;
const chosenName = total(out.merchants["merchant-a"]) <= total(out.merchants["merchant-b"]) ? "merchant-a" : "merchant-b";
const chosen = out.merchants[chosenName];
const completed = await call(PORTS[chosenName], "POST",
  `/checkout_sessions/${chosen.offer_object.id}/complete`,
  { payment_data: { instrument: { type: "card", credential: { type: "spt", token: "tok_visa" } } } });
if (completed.status >= 300) throw new Error(`complete failed: ${completed.status} ${completed.body}`);
out.completion = JSON.parse(completed.body);
out.chosen = chosenName;
await new Promise((r) => setTimeout(r, 1500)); // let the order webhook land
out.webhooks = webhooks;
writeFileSync(`${RUN}/state.json`, JSON.stringify(out, null, 2) + "\n");
console.log("completed:", chosenName, out.completion.status, "order:", out.completion.order?.id,
            "webhooks received:", webhooks.length);
hookServer.close();
