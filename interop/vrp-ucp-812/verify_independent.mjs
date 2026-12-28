// Independent verifier for Rouiada Abbas's UCP lodging-booking worked example
// (vacationrentalprotocol.com/docs/interop/ucp-lodging-booking, 2026-12-27).
// Written for the Dec 28 programme from the example's published description
// (its field table and three outcomes), NOT by running the VRP repository's
// own scripts. Reads cases.json as data only. Offline: no network calls.
// Fixed evaluation inputs come from the case file itself: the per-case `now`
// (default 2026-06-02T12:05:00Z) and the fixed JWKS published in the file
// (the repository's public test key; domain example-host.invalid is reserved).
//
// Usage: node verify_independent.mjs <cases.json>
import { readFileSync } from "node:fs";
import { createPublicKey, verify as cryptoVerify } from "node:crypto";

const doc = JSON.parse(readFileSync(process.argv[2], "utf8"));
const MINOR_DIGITS = { EUR: 2, USD: 2, GBP: 2, SEK: 2, HUF: 2, JPY: 0, KRW: 0, BHD: 3, KWD: 3 };
const b64u = (s) => Buffer.from(s, "base64url");
const parseTime = (s) => Date.parse(s);

function toMinor(amount, price) {
  if (typeof amount !== "number" || typeof price?.minor_unit !== "boolean") return null;
  if (price.minor_unit) return Number.isSafeInteger(amount) ? amount : null;
  if (!(price.currency in MINOR_DIGITS)) return null;
  const m = amount * 10 ** MINOR_DIGITS[price.currency];
  return Number.isSafeInteger(m) ? m : null;
}
const sameUrl = (a, b) => { try { return new URL(a).href === new URL(b).href; } catch { return false; } };
const onDomain = (url, domain) => { try { return new URL(url).hostname === domain; } catch { return false; } };

function verifyJws(jws, jwks) {
  const parts = String(jws || "").split(".");
  if (parts.length !== 3) return { ok: false, reason: "malformed_jws" };
  let header, payload;
  try {
    header = JSON.parse(b64u(parts[0]).toString("utf8"));
    payload = JSON.parse(b64u(parts[1]).toString("utf8"));
  } catch { return { ok: false, reason: "unparseable_jws" }; }
  if (header.alg !== "EdDSA") return { ok: false, reason: "alg_not_eddsa", header, payload };
  const jwk = (jwks?.keys || []).find((k) => k.kid === header.kid);
  if (!jwk) return { ok: false, reason: "unknown_kid", header, payload };
  let key;
  try { key = createPublicKey({ key: jwk, format: "jwk" }); } catch { return { ok: false, reason: "unusable_key", header, payload }; }
  const data = Buffer.from(`${parts[0]}.${parts[1]}`, "ascii");
  let ok = false;
  try { ok = cryptoVerify(null, data, key, b64u(parts[2])); } catch { ok = false; }
  return { ok, reason: ok ? null : "signature_mismatch", header, payload };
}

export function compare({ session, offerJws, fetchedDomain, discovery, jwks, now, asked }) {
  const none = (...reasons) => ({ result: "no_comparison", reasons });
  if (!session || typeof session !== "object") return none("no_session");
  if (session.ucp?.status === "error") return none("session_error");
  if (session.status === "canceled") return none("session_canceled");
  const totals = Array.isArray(session.totals) ? session.totals.filter((t) => t?.type === "total") : [];
  if (totals.length !== 1) return none("session_total_unclear");
  const nowMs = typeof now === "number" ? now : parseTime(now);
  if (!Number.isFinite(nowMs)) return none("clock_unreadable");
  const jws = offerJws ?? session.vrp_offer?.jws;
  if (!jws) return none("no_signed_offer");
  if (discovery?.protocol !== "vacation-rental-protocol" || discovery?.protocol_version !== "0.1") return none("discovery_not_vrp_v0.1");
  const v = verifyJws(jws, jwks);
  if (!v.ok) return none(v.reason);
  const offer = v.payload;
  if (offer.canonical_domain !== fetchedDomain || discovery.canonical_domain !== fetchedDomain) return none("offer_domain_mismatch");
  // VRP Core v0.1 rules (sections 5-7 as summarised in the example and verified Dec 27):
  const reasons = [];
  const gen = parseTime(offer.generated_at), until = parseTime(offer.valid_until);
  if (!Number.isFinite(gen) || !Number.isFinite(until) || until <= gen) reasons.push("validity_window_invalid");
  if (until - gen > 900_000) reasons.push("validity_over_900s");
  if (nowMs >= until) reasons.push("expired");
  if (offer.request?.check_in !== asked.check_in || offer.request?.check_out !== asked.check_out || offer.request?.guests !== asked.guests) reasons.push("request_mismatch");
  if (offer.availability?.available !== true) reasons.push("not_available");
  if (offer.price?.exact !== true) reasons.push("price_not_exact");
  if (offer.agent_permission?.may_quote_as_official_direct_offer !== true) reasons.push("quoting_not_permitted");
  if (!onDomain(offer.booking?.direct_booking_url, offer.canonical_domain)) reasons.push("booking_url_off_node");
  const promised = toMinor(offer.price?.agent_total, offer.price);
  if (promised === null) reasons.push("amount_not_convertible");
  if (reasons.length) return none(...reasons);
  const diffs = [];
  const differ = (field, signed, inSession) => { if (signed !== inSession) diffs.push({ field, signed, session: inSession ?? null }); };
  const stay = session.stays?.[0];
  differ("number_of_stays", 1, session.stays?.length);
  differ("property", offer.property?.property_id, session.property?.id);
  differ("check_in", offer.request.check_in, stay?.stay_dates?.start_date);
  differ("check_out", offer.request.check_out, stay?.stay_dates?.end_date);
  differ("guests", offer.request.guests, stay?.occupancy?.total);
  differ("currency", offer.price.currency, session.currency);
  differ("total", promised, totals[0].amount);
  const signedUrl = offer.booking.direct_booking_url;
  if (!sameUrl(signedUrl, session.continue_url)) {
    differ(onDomain(session.continue_url, offer.canonical_domain) ? "handoff_address" : "handoff_site", signedUrl, session.continue_url);
  }
  return diffs.length ? { result: "differs", differences: diffs } : { result: "matches" };
}

let fail = 0;
const rows = [];
for (const c of doc.cases) {
  const got = compare({
    session: c.session, offerJws: c.offer_jws,
    fetchedDomain: c.fetched_domain ?? doc.fetched_domain,
    discovery: c.discovery ?? doc.discovery, jwks: doc.jwks,
    now: c.now ?? doc.now, asked: doc.asked,
  });
  const ok = JSON.stringify(got) === JSON.stringify(c.expected);
  if (!ok) fail++;
  rows.push({ case: c.name, expected: c.expected, got, agree: ok });
  console.log(`${ok ? "ok  " : "FAIL"} ${c.name}: got ${JSON.stringify(got)} expected ${JSON.stringify(c.expected)}`);
}
// Extra clocks the case file cannot express (from the example's own runner description):
for (const now of [undefined, "2026-13-99T00:00:00Z"]) {
  const c = doc.cases[0];
  const got = compare({ session: c.session, offerJws: c.offer_jws, fetchedDomain: doc.fetched_domain, discovery: doc.discovery, jwks: doc.jwks, now, asked: doc.asked });
  const ok = got.reasons?.[0] === "clock_unreadable";
  if (!ok) fail++;
  console.log(`${ok ? "ok  " : "FAIL"} clock ${now}: got ${JSON.stringify(got)}`);
}
console.log(JSON.stringify({ total: doc.cases.length, failures: fail, rows }, null, 2));
process.exit(fail ? 1 : 0);
