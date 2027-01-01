// Analyzer for the supersession control (see make_control.mjs and
// ../../README.md). Verifies each control quote's compact JWS under the
// same rules as verify_independent.mjs (EdDSA, kid resolved in the
// supplied JWKS), then evaluates every variant and prints SEPARATED
// conclusions. The governing rule, stated in the control itself: a later
// signature ALONE does not establish supersession; supersession is
// reported as established only where explicit supersession evidence is
// present in the variant.
//
// Usage: node analyze.mjs [path-to-control.json]
import { readFileSync } from "node:fs";
import { createPublicKey, verify as cryptoVerify, createHash } from "node:crypto";

const path = process.argv[2] ?? new URL("./control.json", import.meta.url).pathname;
const ctl = JSON.parse(readFileSync(path, "utf8"));
const b64u = (s) => Buffer.from(s, "base64url");
const t = (s) => Date.parse(s);

function verifyJws(jws, jwks) {
  const parts = String(jws || "").split(".");
  if (parts.length !== 3) return { ok: false, reason: "malformed_jws" };
  let header, payload;
  try { header = JSON.parse(b64u(parts[0]).toString("utf8")); payload = JSON.parse(b64u(parts[1]).toString("utf8")); }
  catch { return { ok: false, reason: "unparseable_jws" }; }
  if (header.alg !== "EdDSA") return { ok: false, reason: "alg_not_eddsa", header, payload };
  const jwk = (jwks?.keys || []).find((k) => k.kid === header.kid);
  if (!jwk) return { ok: false, reason: "unknown_kid", header, payload };
  let key; try { key = createPublicKey({ key: jwk, format: "jwk" }); } catch { return { ok: false, reason: "unusable_key", header, payload }; }
  let ok = false; try { ok = cryptoVerify(null, Buffer.from(`${parts[0]}.${parts[1]}`, "ascii"), key, b64u(parts[2])); } catch { ok = false; }
  return { ok, reason: ok ? null : "signature_mismatch", header, payload };
}

// 1. Verify every quote object first; nothing below trusts an unverified quote.
let fail = 0;
const verified = {};
for (const [key, q] of Object.entries(ctl.quotes)) {
  const v = verifyJws(q.jws, ctl.jwks);
  const windowOk = t(q.payload.valid_until) > t(q.payload.generated_at) && t(q.payload.valid_until) - t(q.payload.generated_at) <= 900_000;
  const consistent = v.ok && v.payload.price.agent_total === q.total_minor && v.payload.booking.offer_id === q.offer_id;
  verified[key] = { ...q, verified: v.ok && windowOk && consistent, sha256: createHash("sha256").update(q.jws).digest("hex") };
  console.log(`${verified[key].verified ? "ok  " : "FAIL"} quote ${key}: signature ${v.ok ? "valid" : v.reason}, window ${(t(q.payload.valid_until) - t(q.payload.generated_at)) / 1000}s, total EUR ${q.total_minor / 100}, sha256 ${verified[key].sha256.slice(0, 16)}…`);
  if (!verified[key].verified) fail++;
}

// 2. Evaluate variants with separated conclusions.
const now = t(ctl.evaluated_at);
const sessionAt = t("2026-06-02T12:05:00Z");
const results = [];
for (const variant of ctl.variants) {
  const earlier = verified[variant.earlier], later = verified[variant.later];
  const session = ctl.sessions[variant.session];
  const sessionTotal = session.totals.find((x) => x.type === "total")?.amount;
  const carried = verifyJws(session.vrp_offer?.jws, ctl.jwks);
  const carriedId = carried.payload?.booking?.offer_id ?? null;
  const earlierValidAtSession = earlier.verified && t(earlier.payload.generated_at) <= sessionAt && sessionAt < t(earlier.payload.valid_until);
  const laterValidAtSession = later.verified && t(later.payload.generated_at) <= sessionAt && sessionAt < t(later.payload.valid_until);
  const explicitSupersession = variant.supersession_evidence !== "none" && later.payload.supersedes?.offer_id === earlier.offer_id;
  const superseded = explicitSupersession ? "established (explicit supersedes reference in the later quote; experimental member, not a VRP v0.1 field)"
    : "NOT established — a later signature alone does not establish supersession, and no supersession evidence is present in this variant";
  let applicable;
  if (explicitSupersession) applicable = `later quote only (EUR ${later.total_minor / 100}); earlier quote superseded by explicit reference`;
  else if (!earlierValidAtSession && laterValidAtSession) applicable = `later quote only (EUR ${later.total_minor / 100}); earlier quote no longer applicable because its own validity window had ended — expiry, not supersession`;
  else if (earlierValidAtSession && laterValidAtSession) applicable = `BOTH quotes remain applicable (EUR ${earlier.total_minor / 100} and EUR ${later.total_minor / 100}); neither signature displaces the other`;
  else applicable = "neither quote applicable at session time";
  const r = {
    variant: variant.name,
    displayed: `EUR ${ctl.display_observation.amount_minor / 100} (observed ${ctl.display_observation.observed_at}, still displayed at session time; attestation: ${ctl.display_observation.attestation})`,
    business_signed: `EUR ${earlier.total_minor / 100} at ${earlier.payload.generated_at} (offer ${earlier.offer_id}, signature verified) and EUR ${later.total_minor / 100} at ${later.payload.generated_at} (offer ${later.offer_id}, signature verified) — two distinct signed objects`,
    commitment_applicable_at_session: applicable,
    later_quote_superseded_earlier: superseded,
    session_carried: `EUR ${sessionTotal / 100}, carrying signed offer ${carriedId} in vrp_offer (signature verified: ${carried.ok})`,
    simulated_paid: `EUR ${sessionTotal / 100} (simulated only: the session total is the amount that would be paid as quoted for the carried offer; no booking was made and no payment moved)`,
    guest_acceptance: "not evidenced in any variant — session status is requires_escalation to the host's own site; no acceptance act is recorded",
    indeterminate: [
      ...(earlierValidAtSession && laterValidAtSession && !explicitSupersession ? ["which of the two still-valid quotes the Business would honour for a guest who saw the 400 display — the signatures alone do not say"] : []),
      "whether the 400 display derived from the signed 400 quote or from an unattributed source — the display carries no attestation either way",
      "the guest's acceptance and the final contractual terms — both sit beyond the session, on the host's own site",
    ],
    note: variant.note,
  };
  results.push(r);
  console.log(`\n== ${r.variant} ==`);
  for (const [k, v] of Object.entries(r)) if (k !== "variant") console.log(`${k}: ${Array.isArray(v) ? v.join("; ") : v}`);
}
console.log(`\ncontrol evaluation: ${results.length} variants, quote/fixture failures=${fail}`);
process.exit(fail ? 1 : 0);
