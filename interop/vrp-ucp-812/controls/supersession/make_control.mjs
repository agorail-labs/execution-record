// Generator for the supersession control requested by Rouiada Abbas on
// UCP Discussion #812 (see ../../README.md, "Supersession control").
//
// Scenario: the Business signs a quote for EUR 400 and that quote is
// retained; the Business subsequently signs a separate quote for EUR 480;
// the guest-facing display remains 400; the booking session carries 480.
//
// Everything is synthetic and offline. The signing key is a test key for
// the reserved domain example-host.invalid, derived deterministically
// from a labelled seed so anyone can regenerate byte-identical quotes.
// It is NOT the Vacation Rental Protocol's published test key: the
// control quotes are our synthetic construction of the requested
// scenario, and they are verified with the same independent verifier
// logic as the original 16 cases (EdDSA over the signing input, kid
// resolved in the JWKS supplied with the control).
//
// Usage: node make_control.mjs   (writes control.json next to this file)
import { createHash, createPrivateKey, createPublicKey, sign as cryptoSign } from "node:crypto";
import { writeFileSync } from "node:fs";

const seed = createHash("sha256").update("ucp812 supersession control synthetic test key v1 (example-host.invalid)").digest();
const pkcs8 = Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), seed]);
const priv = createPrivateKey({ key: pkcs8, format: "der", type: "pkcs8" });
const pub = createPublicKey(priv);
const pubJwk = pub.export({ format: "jwk" });
const KID = "example-host.invalid-agorail-control-2026";
const jwks = { keys: [{ kty: "OKP", crv: "Ed25519", kid: KID, use: "sig", alg: "EdDSA", key_ops: ["verify"], x: pubJwk.x }] };

const b64u = (buf) => Buffer.from(buf).toString("base64url");
function signQuote(payload) {
  const header = { alg: "EdDSA", typ: "JWT", kid: KID };
  const input = `${b64u(JSON.stringify(header))}.${b64u(JSON.stringify(payload))}`;
  const sig = cryptoSign(null, Buffer.from(input, "ascii"), priv);
  return `${input}.${b64u(sig)}`;
}

const DOMAIN = "example-host.invalid";
function quote({ offer_id, total, generated_at, valid_until, supersedes }) {
  const payload = {
    kind: "verified_stay_offer", protocol_version: "0.1", canonical_domain: DOMAIN, node_id: DOMAIN,
    generated_at, valid_until,
    request: { check_in: "2026-09-12", check_out: "2026-09-15", guests: 2 },
    property: { property_id: "example-property", name: "Example Host Stay", url: `https://${DOMAIN}/` },
    availability: { available: true, source: "official_host_domain" },
    price: { currency: "EUR", public_total: total, agent_total: total, minor_unit: true, exact: true },
    booking: {
      direct_booking_url: `https://${DOMAIN}/book?checkIn=2026-09-12&checkOut=2026-09-15&guests=2&offer_id=${offer_id}`,
      offer_id,
    },
    agent_permission: { may_quote_as_official_direct_offer: true, must_not_claim_ota_comparison_without_signed_ota_price: true },
  };
  // EXPERIMENTAL, NOT VRP v0.1: the "supersedes" member below is supplied
  // control evidence only. VRP v0.1 defines no supersedes field or link;
  // the explicit-supersession variant exists to show what changes when
  // such evidence IS present, against the variants where it is absent.
  if (supersedes) payload.supersedes = supersedes;
  return { offer_id, total_minor: total, generated_at, valid_until, payload, jws: signQuote(payload) };
}

const q400overlap = quote({ offer_id: "offer-ctrl-400", total: 40000, generated_at: "2026-06-02T12:00:00Z", valid_until: "2026-06-02T12:10:00Z" });
const q400expired = quote({ offer_id: "offer-ctrl-400", total: 40000, generated_at: "2026-06-02T12:00:00Z", valid_until: "2026-06-02T12:04:00Z" });
const q480plain = quote({ offer_id: "offer-ctrl-480", total: 48000, generated_at: "2026-06-02T12:03:00Z", valid_until: "2026-06-02T12:13:00Z" });
const q480superseding = quote({ offer_id: "offer-ctrl-480", total: 48000, generated_at: "2026-06-02T12:03:00Z", valid_until: "2026-06-02T12:13:00Z", supersedes: { offer_id: "offer-ctrl-400" } });

function session({ id, total, carried, url }) {
  return {
    ucp: { version: "2026-12-22", status: "success", capabilities: { "dev.ucp.lodging.booking": [{ version: "2026-12-22" }], "com.vacationrentalprotocol.example.offer_in_booking": [{ version: "2026-12-22" }] }, payment_handlers: {} },
    id, status: "requires_escalation",
    property: { id: "example-property", name: "Example Host Stay", address: { address_locality: "Exampletown", address_country: "SE" } },
    stays: [{ id: "offer-example-1", accommodation_type: { id: "entire-home", title: "Entire home", capacity: { total: 4 } }, rate_plan: { id: "direct", title: "Direct booking" }, occupancy: { adults: 2, total: 2 }, stay_dates: { start_date: "2026-09-12", end_date: "2026-09-15" }, totals: [{ type: "subtotal", amount: total }, { type: "total", amount: total }] }],
    currency: "EUR",
    totals: [{ type: "subtotal", amount: total }, { type: "total", amount: total }],
    messages: [{ type: "error", code: "continue_on_host_site", severity: "requires_buyer_input", content: "Guest details and payment are entered on the host's own website." }],
    links: [{ type: "terms_of_service", url: `https://${DOMAIN}/terms` }],
    expires_at: "2026-06-02T12:10:00Z",
    continue_url: url,
    vrp_offer: { format: "jws_compact", jws: carried.jws },
  };
}
const sess480 = session({ id: "booking-ctrl-480", total: 48000, carried: q480plain, url: q480plain.payload.booking.direct_booking_url });
const sess400 = session({ id: "booking-ctrl-400", total: 40000, carried: q400overlap, url: q400overlap.payload.booking.direct_booking_url });

const control = {
  description: "Supersession control for UCP Discussion #812, requested by Rouiada Abbas: Business signs 400, quote retained; Business later signs a separate 480; display remains 400; session carries 480. Synthetic, offline. A later signature ALONE does not establish supersession in any variant.",
  requested_by: "Rouiada Abbas (HemmaBo-se), UCP Discussion #812",
  provenance: "Quotes signed by the Business (synthetic test key for example-host.invalid, JWKS below). Display observation is an unattributed third-party observation record: no signature, no Business attestation. Sessions are synthetic UCP lodging booking sessions. No guest acceptance act exists in any variant: every session is requires_escalation to the host's own site.",
  jwks,
  timeline: [
    { at: "2026-06-02T12:00:00Z", event: "Business signs quote offer-ctrl-400 (EUR 400)" },
    { at: "2026-06-02T12:01:00Z", event: "Guest-facing display observed showing EUR 400 (unattributed; no Business signature behind the display)" },
    { at: "2026-06-02T12:03:00Z", event: "Business signs separate quote offer-ctrl-480 (EUR 480)" },
    { at: "2026-06-02T12:05:00Z", event: "Booking session opened (variant-dependent binding); display still shows EUR 400" },
    { at: "2026-06-02T12:06:00Z", event: "Evaluation / observation time for all variants" },
  ],
  display_observation: { amount_minor: 40000, currency: "EUR", observed_at: "2026-06-02T12:01:00Z", observed_again_at: "2026-06-02T12:05:00Z", attestation: "none", source: "third-party-display (synthetic)" },
  quotes: { q400_overlap: q400overlap, q400_expired: q400expired, q480_plain: q480plain, q480_superseding: q480superseding },
  sessions: { sess480, sess400 },
  evaluated_at: "2026-06-02T12:06:00Z",
  variants: [
    { name: "base_overlapping_no_supersession_evidence", earlier: "q400_overlap", later: "q480_plain", session: "sess480", supersession_evidence: "none", note: "The requested control as specified: earlier quote still valid at session time; no supersession relationship stated anywhere." },
    { name: "earlier_expired_before_session", earlier: "q400_expired", later: "q480_plain", session: "sess480", supersession_evidence: "none", note: "Earlier quote's own validity window ended 12:04, before the 12:05 session. Expiry is a property of the earlier quote, not an act of the later one." },
    { name: "explicit_supersession", earlier: "q400_overlap", later: "q480_superseding", session: "sess480", supersession_evidence: "later quote carries an explicit supersedes reference to offer-ctrl-400 (experimental member; VRP v0.1 defines no such field)", note: "The only variant in which supersession is established, and it is established by the explicit reference, not by the later signature alone." },
    { name: "session_bound_to_earlier_quote", earlier: "q400_overlap", later: "q480_plain", session: "sess400", supersession_evidence: "none", note: "A later quote exists, but the session carries the earlier 400 quote and totals 400." },
    { name: "session_bound_to_later_quote", earlier: "q400_overlap", later: "q480_plain", session: "sess480", supersession_evidence: "none", note: "Same evidence as the base variant; isolates the session-binding fact." },
    { name: "no_guest_acceptance_evidence", earlier: "q400_overlap", later: "q480_plain", session: "sess480", supersession_evidence: "none", note: "Base evidence, read for acceptance only: the session is requires_escalation; no acceptance act by the guest is recorded in any variant." },
  ],
};

writeFileSync(new URL("./control.json", import.meta.url), JSON.stringify(control, null, 2) + "\n");
console.log("wrote control.json");
