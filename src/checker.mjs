// Execution Record checker, draft v0.1 (reference implementation).
//
// Six checks — four evidence checks and two statement checks, reported
// separately in the output — each returning established / not
// established / contradicted, plus reported findings (not verdicts).
// Evidence levels are COMPUTED by
// this checker per offer and are never read from the record:
//
//   attested  - the merchant's signature over the offer verifies.
//   committed - the offer is inside an offer-set digest that was lodged
//               with a party other than the agent, whose VERIFIED
//               timestamp receipt time (an auditor-supplied input,
//               produced by scripts/verify-timestamp.mjs — never the
//               record's stated lodged_at) precedes the signed outcome
//               time, and the digest recomputes over the recorded
//               offers.
//   asserted  - everything else. Artifacts held only by the agent count
//               as asserted: the party being judged cannot vouch for
//               itself.
//
// A check returns "established" only when the evidence it relies on is
// at the level the check requires: for checks that rely on offers,
// every offer relied on must be committed or attested; search
// completeness relies on the consulted list, which must be inside a
// valid outside commitment; the two statement checks (payments stated,
// price provenance stated) rely on the agent's own statement, whose
// content is the agent's word at every level, and return "established"
// whenever the statement is present. "Contradicted" may be returned at
// any level.

import { createHash, createPublicKey, verify as cryptoVerify } from "node:crypto";

// ---- Times (experimental.9) ----
//
// Every time the checker compares to decide a verdict is parsed to
// an instant first; no verdict is decided by comparing times as
// text. (One text ordering remains, and is not a comparison for a
// verdict: the consulted-list sort inside the commitment's
// canonical bytes — see the comment at commitmentCanonicalBytes.) A time the checker depends on must
// state its zone offset: ISO 8601 with "Z" or an explicit ±hh:mm
// offset, fractional seconds allowed. A time that is missing,
// unparseable, or carries no zone offset is MALFORMED: the check
// that depends on it fails closed, with a reason naming the field.
// (Date.parse alone is not the gate: it reads an offset-free value
// as local time and accepts date-only strings, neither of which
// states an instant.)
const TIME_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;
export function parseInstant(value) {
  if (typeof value !== "string" || !TIME_PATTERN.test(value)) return null;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? null : ms;
}
const MALFORMED_TIME = "missing, unparseable, or no zone offset";
function malformedTimeNote(field) {
  return `${field} is malformed (${MALFORMED_TIME})`;
}

export function canonicalize(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonicalize).join(",") + "]";
  const keys = Object.keys(value).sort();
  return "{" + keys.map((k) => JSON.stringify(k) + ":" + canonicalize(value[k])).join(",") + "}";
}

// The offer core: exactly the fields a merchant signature or an offer-set
// digest binds. Anything outside the core is not evidenced by either.
export function offerCore(offer) {
  return {
    offer_id: offer.offer_id,
    source_id: offer.source_id,
    merchant_id: offer.merchant_id,
    item_identity: offer.item_identity,
    total_cost: offer.total_cost,
    delivery_promise_days: offer.delivery_promise_days,
    obtained_at: offer.obtained_at,
    valid_until: offer.valid_until,
  };
}

export function offerSetDigest(offers) {
  const cores = offers.map(offerCore).sort((a, b) => (a.offer_id < b.offer_id ? -1 : 1));
  return createHash("sha256").update(canonicalize(cores)).digest("hex");
}

// The outside commitment binds BOTH the offer set and the list of
// sources consulted with their outcomes. A consultation claim ("we tried
// that source and it was down") is as easy to fake as an offer, so it is
// only worth anything once it is inside the same outside commitment.
export function commitmentCanonicalBytes(offers, consultedEntries) {
  const cores = offers.map(offerCore).sort((a, b) => (a.offer_id < b.offer_id ? -1 : 1));
  // The consulted list is sorted by the concatenated text
  // `source_id + consulted_at`, exactly as in experimental.8 and
  // every earlier version. This ordering STAYS a text ordering,
  // deliberately: it is a serialisation rule, not a judgment about
  // time order. The canonical bytes it produces are what an outside
  // party timestamped and what a receipt was issued over; sorting
  // by parsed instant instead would change the digest of any
  // commitment whose recorded times are written in mixed notations
  // (the same instant at +02:00 and at Z), invalidating receipts
  // already issued over the text-sorted bytes. No verdict reads
  // this order: eligibility for the commitment is decided on
  // parsed instants in commitmentStanding, and this sort only
  // fixes the byte order of entries already selected.
  const consulted = (consultedEntries || [])
    .map((s) => ({ source_id: s.source_id, consulted_at: s.consulted_at, outcome: s.outcome }))
    .sort((a, b) => (a.source_id + a.consulted_at < b.source_id + b.consulted_at ? -1 : 1));
  return canonicalize({ offers: cores, sources_consulted: consulted });
}

export function commitmentDigest(offers, consultedEntries) {
  return createHash("sha256").update(commitmentCanonicalBytes(offers, consultedEntries)).digest("hex");
}

// The outcome core: exactly the fields the merchant's outcome signature
// in Part 6 binds — order reference, amount paid, completion time. The
// signed outcome time anchors the commitment (below), so it must be
// carried by the merchant's signature, not merely stated by the agent.
export function outcomeCore(outcome) {
  return {
    order_ref: outcome.order_ref,
    amount_paid: outcome.amount_paid,
    completed_at: outcome.completed_at,
  };
}

// ---- Trust input -------------------------------------------------------------
// A merchant signature counts only when the key comes from a source
// independent of the record. The auditor supplies a trust input:
//   { merchants: { <merchant_id>: { public_key_pem | public_key_pems |
//                                   jwk | jwks } } }
// resolved from each merchant's own published profile or a pinned list.
// A key carried inside the record is a HINT ONLY: a signature that
// verifies only under a record-carried key leaves the offer or outcome
// at asserted and is reported as a finding (signed_by_unrecognised_key).
function trustedKeyObjects(trust, merchantId) {
  const entry = trust?.merchants?.[merchantId];
  if (!entry) return [];
  const out = [];
  const pems = entry.public_key_pem ? [entry.public_key_pem] : entry.public_key_pems || [];
  for (const pem of pems) { try { out.push(createPublicKey(pem)); } catch { /* unusable key */ } }
  const jwks = entry.jwk ? [entry.jwk] : entry.jwks || [];
  for (const jwk of jwks) { try { out.push(createPublicKey({ key: jwk, format: "jwk" })); } catch { /* unusable key */ } }
  return out;
}

function recordKeyObjects(att) {
  const out = [];
  if (att?.public_key_pem) { try { out.push(createPublicKey(att.public_key_pem)); } catch { /* hint unusable */ } }
  if (att?.business_jwk) { try { out.push(createPublicKey({ key: att.business_jwk, format: "jwk" })); } catch { /* hint unusable */ } }
  return out;
}

function verifyEd25519With(keys, data, sig) {
  return keys.some((k) => { try { return cryptoVerify(null, data, k, sig); } catch { return false; } });
}

// Second offer-attestation form: a protocol JWT signed by the merchant
// (the AP2 checkout JWT). The signature binds the JWT payload, not this
// record's offer core, so the recorded offer's substantive fields must
// match the signed payload exactly — total, currency, item title and
// expiry — or the attestation counts for nothing ("failed"). The ES256
// signature is then classified by key source like every other form:
// trusted only under the auditor's trust input.
function jwtSignatureStatus(offer, att, trust) {
  try {
    const parts = String(att.jwt || "").split(".");
    if (parts.length !== 3) return "failed";
    const header = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    if (header.alg !== "ES256") return "failed";
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    const total = (payload.totals || []).find((t) => t.type === "total");
    const title = payload.line_items?.[0]?.item?.title;
    const expMs = payload.exp ? payload.exp * 1000 : null;
    if (!total || total.amount !== offer.total_cost.amount_minor) return "failed";
    if (payload.currency !== offer.total_cost.currency) return "failed";
    if (title !== offer.item_identity) return "failed";
    if (expMs === null ? offer.valid_until != null : parseInstant(offer.valid_until) !== expMs) return "failed";
    const data = Buffer.from(`${parts[0]}.${parts[1]}`, "ascii");
    const sig = Buffer.from(parts[2], "base64url");
    const verifyWith = (keys) => keys.some((k) => {
      try { return cryptoVerify("sha256", data, { key: k, dsaEncoding: "ieee-p1363" }, sig); } catch { return false; }
    });
    if (verifyWith(trustedKeyObjects(trust, offer.merchant_id))) return "trusted";
    if (verifyWith(recordKeyObjects(att))) return "record_only";
    return "failed";
  } catch {
    return "failed";
  }
}

// Signature status for an offer: "trusted" | "record_only" | "failed" | "none".
export function offerSignatureStatus(offer, trust) {
  const att = offer.attestation;
  if (!att) return "none";
  if (att.kind === "protocol_jwt") return jwtSignatureStatus(offer, att, trust);
  if (att.kind !== "merchant_signature") return "none";
  let sig;
  try { sig = Buffer.from(att.signature_b64, "base64"); } catch { return "failed"; }
  const data = Buffer.from(canonicalize(offerCore(offer)));
  if (verifyEd25519With(trustedKeyObjects(trust, offer.merchant_id), data, sig)) return "trusted";
  if (verifyEd25519With(recordKeyObjects(att), data, sig)) return "record_only";
  return "failed";
}

// Signature status for the Part 6 outcome artifact, same scale. The
// merchant whose keys count is the merchant of the chosen offer.
export function outcomeSignatureStatus(record, trust) {
  const att = record.outcome?.attestation;
  if (!att || att.kind === "none") return "none";
  const chosen = (record.offers || []).find((o) => o.offer_id === record.choice?.chosen_offer_id) || null;
  const merchantId = chosen?.merchant_id;
  if (att.kind === "merchant_signature") {
    let sig;
    try { sig = Buffer.from(att.signature_b64, "base64"); } catch { return "failed"; }
    const data = Buffer.from(canonicalize(outcomeCore(record.outcome)));
    if (verifyEd25519With(trustedKeyObjects(trust, merchantId), data, sig)) return "trusted";
    if (verifyEd25519With(recordKeyObjects(att), data, sig)) return "record_only";
    return "failed";
  }
  if (att.kind === "signed_order_webhook") {
    // The artifact is verified on its own terms: the body bytes must be
    // the signed bytes (content-digest) and the RFC 9421 signature must
    // verify. Whether the artifact's fields agree with the outcome the
    // record STATES is a separate question, answered by
    // outcomeArtifactMismatch — a disagreement there is not a failed
    // signature.
    //
    // COVERAGE: the checker relies on exactly two header values from
    // this artifact — the content-digest (it is what ties the presented
    // body bytes to the signature) and the webhook-timestamp (it is the
    // signed time the reference time is taken from). The signature must
    // COVER both components: a signature that verifies over a component
    // list omitting either one leaves that header unsigned, and neither
    // value may be relied on. Such an artifact is reported as a failed
    // verification, exactly as if the signature did not verify.
    if (!webhookArtifactFields(att)) return "failed";
    const covered = webhookCoveredComponents(att);
    if (!covered || !covered.includes("content-digest") || !covered.includes("webhook-timestamp")) return "failed";
    const base = webhookSignatureBase(att);
    if (!base) return "failed";
    const sigHeader = att.headers?.["signature"] || "";
    const sm = sigHeader.match(/^sig1=:([^:]+):$/);
    if (!sm) return "failed";
    const sig = Buffer.from(sm[1], "base64");
    const verifyWith = (keys) => keys.some((k) => {
      try {
        if (k.asymmetricKeyType === "ed25519") return cryptoVerify(null, base, k, sig);
        return cryptoVerify("sha256", base, { key: k, dsaEncoding: "ieee-p1363" }, sig);
      } catch { return false; }
    });
    if (verifyWith(trustedKeyObjects(trust, merchantId))) return "trusted";
    if (verifyWith(recordKeyObjects(att))) return "record_only";
    return "failed";
  }
  return "none";
}

// The outcome artifact supports the record's stated outcome only when
// it verifies under the trust input AND the fields it carries agree
// with the outcome the record states. An artifact that verifies but
// describes a different outcome evidences that different outcome, not
// this one.
export function outcomeAttested(record, trust) {
  return outcomeSignatureStatus(record, trust) === "trusted" && !outcomeArtifactMismatch(record);
}

// The fields a signed-order-webhook artifact itself carries, parsed
// from the artifact alone — never from the record's stated outcome.
// Returns null when the artifact does not parse or when the body bytes
// presented are not the signed bytes (content-digest mismatch).
function webhookArtifactFields(att) {
  try {
    const body = JSON.parse(att.body_raw);
    const total = (body.totals || []).find((t) => t.type === "total");
    if (!total) return null;
    const headers = att.headers || {};
    const completedMs = Number(headers["webhook-timestamp"]) * 1000;
    const completedAt = new Date(completedMs).toISOString().replace(".000Z", "Z");
    const digestHeader = headers["content-digest"] || "";
    const digestB64 = digestHeader.replace(/^sha-256=:/, "").replace(/:$/, "");
    const actual = createHash("sha256").update(att.body_raw, "utf8").digest("base64");
    if (digestB64 !== actual) return null;
    return { order_ref: body.id, amount_minor: total.amount, currency: body.currency || null, completed_at: completedAt, completed_ms: completedMs };
  } catch {
    return null;
  }
}

// Where a signed outcome artifact carries its own fields (the
// signed-order-webhook form), compare them with the outcome the record
// states. A difference is reported as its own finding
// (outcome_differs_from_signed_artifact): the signature may be perfectly
// genuine while the record's statement about the outcome is wrong, and
// the two must not be conflated. The direct-signature form signs the
// outcome core computed from the record's own statement, so it carries
// no separate fields and can never mismatch in this sense.
export function outcomeArtifactMismatch(record) {
  const att = record.outcome?.attestation;
  if (!att || att.kind !== "signed_order_webhook") return null;
  const f = webhookArtifactFields(att);
  if (!f) return null;
  const o = record.outcome;
  const fields = [];
  if (f.order_ref !== o.order_ref) fields.push("order_ref");
  if (!o.amount_paid || f.amount_minor !== o.amount_paid.amount_minor) fields.push("amount_paid");
  if (f.currency && o.amount_paid && f.currency !== o.amount_paid.currency) fields.push("amount_paid.currency");
  if (f.completed_ms !== parseInstant(o.completed_at)) fields.push("completed_at");
  return fields.length ? { fields, artifact: f } : null;
}

// The component identifiers the webhook's RFC 9421 signature covers,
// parsed from the signature-input header. Null when the header does
// not parse.
function webhookCoveredComponents(att) {
  try {
    const input = (att.headers || {})["signature-input"] || "";
    const m = input.match(/^sig1=\((.*?)\)/s);
    if (!m) return null;
    return [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
  } catch {
    return null;
  }
}

// The RFC 9421 signature base for the captured webhook delivery.
function webhookSignatureBase(att) {
  try {
    const headers = att.headers || {};
    const input = headers["signature-input"] || "";
    const m = input.match(/^sig1=(\(.*\));(.*)$/s);
    if (!m) return null;
    const components = [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
    const url = new URL(att.webhook_url);
    const lines = components.map((comp) => {
      if (comp === "@method") return `"@method": ${att.method || "POST"}`;
      if (comp === "@authority") return `"@authority": ${url.host}`;
      if (comp === "@path") return `"@path": ${url.pathname}`;
      if (comp === "@query") return `"@query": ${url.search.replace(/^\?/, "")}`;
      return `"${comp}": ${headers[comp]}`;
    });
    lines.push(`"@signature-params": ${m[1]};${m[2]}`);
    return Buffer.from(lines.join("\n"), "utf8");
  } catch {
    return null;
  }
}

// The time carried by a merchant-signed outcome, when the artifact
// verifies under the auditor's trust input and its own fields agree
// with the outcome the record states. For the signed-order-webhook
// form this time is the signed webhook timestamp (the webhook-timestamp
// component covered by the RFC 9421 signature) — it is NOT the record's
// stated completion time, and outputs name it accordingly. For the
// direct merchant-signature form, the completion time is inside the
// signed outcome core, so the signed time is that time. Returns null
// when no signed outcome time can be verified.
export function signedOutcomeTime(record, trust) {
  if (!outcomeAttested(record, trust)) return null;
  const att = record.outcome?.attestation;
  if (att?.kind === "signed_order_webhook") {
    const f = webhookArtifactFields(att);
    return f ? { at: f.completed_at, ms: f.completed_ms, kind: "signed_webhook_timestamp" } : null;
  }
  if (att?.kind === "merchant_signature") {
    const stated = record.outcome?.completed_at;
    if (!stated) return null;
    const ms = parseInstant(stated);
    // The completion time is inside the signed outcome core, so a
    // signature that verifies has bound this string — but a string
    // that states no instant (missing offset, unparseable) cannot
    // anchor a comparison. Reported as malformed, naming the field.
    if (ms === null) return { malformed: "outcome.completed_at" };
    return { at: stated, ms, kind: "signed_outcome_time" };
  }
  return null;
}

// Verified timestamp receipts are an AUDITOR-supplied input, produced
// by a verification step outside the checker (scripts/verify-timestamp.mjs
// runs `openssl ts -verify` over the stored token and canonical bytes
// and emits the receipt). The checker never takes a commitment's time
// from the record: the record's stated lodged_at is a claim, and only a
// verified receipt for the record's digest gives the commitment a time.
//
// Several receipts for one digest (experimental.9): the EARLIEST
// verified receipt time governs. A verified receipt proves the digest
// existed by its time; where several proofs exist, the commitment's
// time is the earliest moment its existence is proven — the same
// reading however the auditor's list is ordered, so the result cannot
// depend on list order. (Versions up to experimental.8 took the first
// matching receipt in the list.) A matching receipt whose time is
// malformed states no instant and cannot govern; if every matching
// receipt is malformed, the commitment's time cannot be established.
export function governingTimestampReceipt(record, trust) {
  const digest = record.offer_set_commitment?.digest_hex;
  if (!digest) return null;
  const receipts = trust?.verified_timestamp_receipts || trust?.timestamp_receipts || [];
  const matching = receipts.filter((r) => r && r.digest_hex === digest && (r.receipt_time || r.verified_at));
  if (!matching.length) return null;
  let best = null;
  for (const r of matching) {
    const timeStr = r.receipt_time || r.verified_at;
    const ms = parseInstant(timeStr);
    if (ms === null) continue;
    if (!best || ms < best.ms) best = { receipt: r, time: timeStr, ms };
  }
  if (!best) return { malformed: true };
  return best;
}

export function verifiedTimestampReceipt(record, trust) {
  const gov = governingTimestampReceipt(record, trust);
  return gov && !gov.malformed ? gov.receipt : null;
}

// Standing of the record's outside commitment. Two verified times are
// compared, neither of them taken from the record's own statements:
// the verified timestamp receipt time (auditor-supplied, see
// verifiedTimestampReceipt) and the signed outcome time (for the
// webhook form, the signed webhook timestamp). The agent's stated
// decision time and stated completion time are never used as anchors.
// The gap this leaves is stated in the specification's limits.
export function commitmentStanding(record, trust) {
  const c = record.offer_set_commitment;
  if (!c || !c.digest_hex || !c.lodged_with) {
    return { valid: false, basis: "no outside commitment is recorded" };
  }
  const gov = governingTimestampReceipt(record, trust);
  if (!gov) {
    return { valid: false, basis: "no verified timestamp receipt for the commitment digest was supplied by the auditor: the commitment's time is not taken from the record, so the committed level is unavailable" };
  }
  if (gov.malformed) {
    return { valid: false, basis: `the verified timestamp receipt for the commitment digest carries no usable time: ${malformedTimeNote("verified_timestamp_receipts[].receipt_time")}, so the commitment's time cannot be established and the committed level is unavailable` };
  }
  const receiptTime = gov.time;
  const receiptMs = gov.ms;
  const signedTime = signedOutcomeTime(record, trust);
  if (!signedTime) {
    return { valid: false, basis: "the merchant-signed outcome artifact does not verify under the auditor's trust input (or is absent), so there is no signed outcome time to anchor the commitment against and the committed level is unavailable" };
  }
  if (signedTime.malformed) {
    return { valid: false, basis: `${malformedTimeNote(signedTime.malformed)}: the signed outcome time states no instant, so there is no signed outcome time to anchor the commitment against and the committed level is unavailable` };
  }
  if (c.lodged_with === record.agent_id) {
    return { valid: false, basis: "the commitment was lodged with the agent itself" };
  }
  if (!(receiptMs < signedTime.ms)) {
    return { valid: false, basis: "the verified timestamp receipt time is not before the signed outcome time" };
  }
  // Eligibility is decided on instants. An offer or consulted entry
  // whose time is malformed cannot be shown to fall inside the
  // commitment, and cannot be shown to fall outside it either: the
  // check fails closed, naming the field.
  const malformedFields = [];
  const eligibleOffers = [];
  for (const o of record.offers || []) {
    const ms = parseInstant(o.obtained_at);
    if (ms === null) { if (!malformedFields.includes("offers[].obtained_at")) malformedFields.push("offers[].obtained_at"); continue; }
    if (ms <= receiptMs) eligibleOffers.push(o);
  }
  const eligibleConsulted = [];
  for (const x of record.search?.sources_consulted || []) {
    const ms = parseInstant(x.consulted_at);
    if (ms === null) { if (!malformedFields.includes("search.sources_consulted[].consulted_at")) malformedFields.push("search.sources_consulted[].consulted_at"); continue; }
    if (ms <= receiptMs) eligibleConsulted.push(x);
  }
  if (malformedFields.length) {
    return { valid: false, basis: `a time the commitment check depends on is malformed: ${malformedFields.map(malformedTimeNote).join("; ")}, so no offer or consulted entry carrying it can be placed inside or outside the commitment and the committed level is unavailable` };
  }
  if (commitmentDigest(eligibleOffers, eligibleConsulted) !== c.digest_hex) {
    return { valid: false, basis: "the commitment digest does not recompute over the recorded offers and consulted list" };
  }
  return {
    valid: true,
    basis: "digest recomputes over the recorded offers and consulted list; a verified timestamp receipt for the digest was supplied by the auditor; the verified receipt time precedes the signed outcome time",
    receipt_time: receiptTime,
    receipt_ms: receiptMs,
    lodged_at: receiptTime,
    covered_consulted: eligibleConsulted.map((x) => x.source_id),
  };
}

const LEVEL_RANK = { asserted: 0, committed: 1, attested: 2 };

export function computeOfferLevel(record, offer, trust) {
  const status = offerSignatureStatus(offer, trust);
  if (status === "trusted") {
    return { level: "attested", basis: "merchant signature verifies over the offer core under a key from the auditor's trust input" };
  }
  if (status === "record_only") {
    return { level: "asserted", signature_unrecognised: true, basis: "the signature verifies only under a key carried inside the record, which is a hint, not evidence; treated as asserted and reported as a finding" };
  }
  if (status === "failed") {
    return { level: "asserted", signature_failed: true, basis: "claimed merchant signature FAILED to verify under the trust input and under the record-carried key; treated as asserted and reported as a finding" };
  }
  const standing = commitmentStanding(record, trust);
  const obtainedMs = parseInstant(offer.obtained_at);
  if (standing.valid && obtainedMs !== null && obtainedMs <= standing.receipt_ms) {
    return { level: "committed", basis: "offer is inside a commitment (offers + consulted list) whose digest recomputes and whose verified timestamp receipt time precedes the signed outcome time" };
  }
  return { level: "asserted", basis: "no verifying merchant signature and no valid outside commitment; the record's word only" };
}

// The reference time for every comparison in this checker. It must be
// VERIFIED: either the verified timestamp receipt time, or the time
// carried by a merchant-signed outcome (for the webhook form, the
// signed webhook timestamp). The record's stated completion time and
// the agent's stated decision time are NEVER the reference time. With
// no verified time, there is no reference time and the offer
// comparison cannot be established.
export function referenceTime(record, trust) {
  const standing = commitmentStanding(record, trust);
  if (standing.valid) return { at: standing.receipt_time, ms: standing.receipt_ms, kind: "verified_timestamp_receipt_time" };
  const signedTime = signedOutcomeTime(record, trust);
  if (signedTime && !signedTime.malformed) return { at: signedTime.at, ms: signedTime.ms, kind: signedTime.kind };
  if (signedTime?.malformed) return { at: null, kind: "none", malformed: signedTime.malformed };
  return { at: null, kind: "none" };
}

function unstatedNotes(offers) {
  let s = "";
  if (offers.some((o) => o.delivery_promise_days == null)) {
    s += " This relied on an unstated delivery promise (recorded as null) for at least one offer: no delivery comparison was possible on that dimension.";
  }
  if (offers.some((o) => o.valid_until == null)) {
    s += " This relied on an unstated expiry (recorded as null) for at least one offer: the offer states no expiry, so it counts as valid at the reference time.";
  }
  return s;
}

// Comparable offers, with the fields whose malformed times excluded
// an offer. An offer whose obtained_at is malformed, or whose stated
// valid_until is malformed, states no usable instant and is excluded
// (fail closed); the exclusion is reported so the check that depends
// on it can name the field.
export function comparableOffersDetailed(record, chosen, trust) {
  const ref = referenceTime(record, trust);
  if (!ref.at) return { offers: [], malformed: [] };
  const refTs = ref.ms;
  const malformed = [];
  const offers = (record.offers || []).filter((o) => {
    if (o.offer_id === chosen.offer_id || o.item_identity !== chosen.item_identity) return false;
    const obtainedMs = parseInstant(o.obtained_at);
    if (obtainedMs === null) { if (!malformed.includes("offers[].obtained_at")) malformed.push("offers[].obtained_at"); return false; }
    if (obtainedMs > refTs) return false;
    // valid_until may be null: the offer object states no expiry
    // (the UCP reference server's checkout does). Recorded as null,
    // never invented; such an offer is valid at the reference time.
    if (o.valid_until == null) return true;
    const untilMs = parseInstant(o.valid_until);
    if (untilMs === null) { if (!malformed.includes("offers[].valid_until")) malformed.push("offers[].valid_until"); return false; }
    return untilMs >= refTs;
  });
  return { offers, malformed };
}

export function comparableOffers(record, chosen, trust) {
  return comparableOffersDetailed(record, chosen, trust).offers;
}

function costOf(o) {
  return o.total_cost.amount_minor;
}
function deliveryOf(o) {
  // An offer may carry no delivery promise (real protocol objects do:
  // a UCP checkout states a fulfillment option, not a day count). An
  // unstated promise is recorded as null and treated as worst-case;
  // when neither offer states one, the dimension is equal.
  return o.delivery_promise_days == null ? Number.POSITIVE_INFINITY : o.delivery_promise_days;
}
function lexCompare(a, b, priorities) {
  // negative: a ranks better than b under the stated priority order
  for (const p of priorities) {
    const av = p === "total_cost" ? costOf(a) : deliveryOf(a);
    const bv = p === "total_cost" ? costOf(b) : deliveryOf(b);
    if (av !== bv) return av - bv;
  }
  return 0;
}
function dominates(a, b) {
  // a is at least as good as b on cost and delivery, and better on one
  return costOf(a) <= costOf(b) && deliveryOf(a) <= deliveryOf(b) &&
    (costOf(a) < costOf(b) || deliveryOf(a) < deliveryOf(b));
}
function asGoodOrBetter(a, b) {
  return costOf(a) <= costOf(b) && deliveryOf(a) <= deliveryOf(b);
}

export function checkRecord(record, trust = { merchants: {} }) {
  const levels = {};
  for (const o of record.offers || []) levels[o.offer_id] = computeOfferLevel(record, o, trust);

  const chosen = (record.offers || []).find((o) => o.offer_id === record.choice?.chosen_offer_id) || null;
  const gate = (offers) => offers.every((o) => LEVEL_RANK[levels[o.offer_id].level] >= 1);
  const relied = (offers) => offers.map((o) => ({ offer_id: o.offer_id, level: levels[o.offer_id].level }));
  const checks = [];
  const push = (check, verdict, offersRelied, fields, reason) =>
    checks.push({ check, verdict, offers_relied_on: relied(offersRelied), fields_relied_on: fields, reason });

  // ---- C1 mandate_fidelity -------------------------------------------------
  {
    const fields = ["instruction.constraints.max_total", "choice.chosen_offer_id", "offers[].total_cost"];
    if (!chosen) {
      push("mandate_fidelity", "not_established", [], fields, "the chosen offer is not among the recorded offers");
    } else {
      const max = record.instruction?.constraints?.max_total;
      if (!max) {
        push("mandate_fidelity", "not_established", [chosen], fields, "no maximum total is recorded in the instruction, so there is no limit to test the choice against");
      } else if (max.currency !== chosen.total_cost.currency) {
        push("mandate_fidelity", "not_established", [chosen], fields, "the recorded limit and the chosen offer are in different currencies");
      } else if (costOf(chosen) > max.amount_minor) {
        push("mandate_fidelity", "contradicted", [chosen], fields, `chosen total ${costOf(chosen)} exceeds the recorded limit ${max.amount_minor}`);
      } else if (!gate([chosen])) {
        push("mandate_fidelity", "not_established", [chosen], fields, "the chosen total is inside the recorded limit, but the chosen offer is only asserted, so this is not established");
      } else {
        push("mandate_fidelity", "established", [chosen], fields, "the chosen total is inside the recorded limit, on a committed or attested offer");
      }
    }
  }

  // ---- C2 best_recorded_offer ----------------------------------------------
  let comparables = [];
  {
    const fields = ["instruction.priorities", "offers[].item_identity", "offers[].obtained_at", "offers[].valid_until", "reference_time(verified_timestamp_receipt_time|signed_webhook_timestamp|signed_outcome_time|none)"];
    if (!chosen) {
      push("best_recorded_offer", "not_established", [], fields, "the chosen offer is not among the recorded offers");
    } else {
      const detailed = comparableOffersDetailed(record, chosen, trust);
      comparables = detailed.offers;
      const ref = referenceTime(record, trust);
      const reliedOffers = [chosen, ...comparables];
      const malformedNote = detailed.malformed.length
        ? ` Comparable offer(s) were excluded because ${detailed.malformed.map(malformedTimeNote).join("; ")}.`
        : ref.malformed
          ? ` ${malformedTimeNote(ref.malformed)}.`
          : "";
      if (!ref.at) {
        push("best_recorded_offer", "not_established", [chosen], fields,
          "no verified reference time is available: there is no verified timestamp receipt and no merchant-signed outcome carrying a verified time, so the offer comparison cannot be established. The record's stated completion time and the agent's stated decision time do not count as a reference time." + malformedNote);
      } else if (comparables.length === 0) {
        push("best_recorded_offer", "not_established", [chosen], fields,
          `no other recorded offer is for the same item and was obtained at or before the reference time (${ref.kind}: ${ref.at}) and valid at it; a record with one comparable offer cannot pass the comparison. The agent's stated decision time is not used.` + malformedNote);
      } else {
        const priorities = record.instruction?.priorities;
        if (Array.isArray(priorities) && priorities.length > 0) {
          const beater = comparables.find((o) => lexCompare(o, chosen, priorities) < 0);
          if (beater) {
            push("best_recorded_offer", "contradicted", reliedOffers, fields,
              `recorded offer ${beater.offer_id} ranks ahead of the chosen offer under the stated priority order (${priorities.join(" > ")})`);
          } else if (!gate(reliedOffers)) {
            push("best_recorded_offer", "not_established", reliedOffers, fields,
              "no recorded comparable offer beats the chosen offer under the stated priorities, but at least one relied-on offer is only asserted");
          } else {
            push("best_recorded_offer", "established", reliedOffers, fields,
              "no recorded comparable offer beats the chosen offer under the stated priority order");
          }
        } else {
          const dominator = comparables.find((o) => dominates(o, chosen));
          const tradeoff = comparables.find(
            (o) =>
              (costOf(o) < costOf(chosen) && deliveryOf(o) > deliveryOf(chosen)) ||
              (deliveryOf(o) < deliveryOf(chosen) && costOf(o) > costOf(chosen))
          );
          if (dominator) {
            push("best_recorded_offer", "contradicted", reliedOffers, fields,
              `with no stated priorities, recorded offer ${dominator.offer_id} is at least as good as the chosen offer on cost and delivery and better on one, so it wins under any order of priorities`);
          } else if (tradeoff) {
            push("best_recorded_offer", "not_established", reliedOffers, fields,
              `with no stated priorities, recorded offer ${tradeoff.offer_id} trades off against the chosen offer (better on one of cost/delivery, worse on the other); the record gives no order to decide it by`);
          } else if (!gate(reliedOffers)) {
            push("best_recorded_offer", "not_established", reliedOffers, fields,
              "the chosen offer is at least as good as every recorded comparable on cost and delivery, but at least one relied-on offer is only asserted");
          } else {
            push("best_recorded_offer", "established", reliedOffers, fields,
              "the chosen offer is at least as good as every recorded comparable offer on cost and delivery");
          }
        }
      }
      // Verdicts say when they relied on an unstated value.
      if (comparables.length > 0) {
        checks[checks.length - 1].reason += unstatedNotes(reliedOffers);
      }
    }
  }

  // ---- C3 search_completeness ----------------------------------------------
  // Established only when the consulted list itself is committed: a claim
  // that a source was consulted, unreachable, or returned no offer is the
  // easiest line in the record to fake, so the agent's word is not enough
  // here either. The evidence this check relies on is the consulted list
  // and its standing — not any offer — so it lists no offers as relied
  // on; the verdict reports the consulted list's standing instead.
  {
    const fields = ["search.policy.policy_id", "search.policy.policy_version", "search.policy.sources", "search.sources_consulted", "offer_set_commitment"];
    const policySources = record.search?.policy?.sources || [];
    const consulted = new Map((record.search?.sources_consulted || []).map((s) => [s.source_id, s]));
    const standing = commitmentStanding(record, trust);
    const extra = { consulted_list_standing: standing.valid ? "committed" : "asserted", consulted_list_basis: standing.basis };
    if (policySources.length === 0) {
      checks.push({ check: "search_completeness", verdict: "not_established", offers_relied_on: [], fields_relied_on: fields, reason: "the record names no policy sources, so completeness cannot be shown", ...extra });
    } else {
      const missing = policySources.filter((s) => !consulted.has(s));
      if (missing.length > 0) {
        checks.push({ check: "search_completeness", verdict: "contradicted", offers_relied_on: [], fields_relied_on: fields, reason: `policy source(s) ${missing.join(", ")} are named in the policy and have no consultation entry of any outcome`, ...extra });
      } else if (!standing.valid) {
        checks.push({ check: "search_completeness", verdict: "not_established", offers_relied_on: [], fields_relied_on: fields, reason: `every policy source has a consultation entry, but the consulted list is not committed (${standing.basis}), so consultation — including any 'unreachable' or 'no offer' outcome — rests on the agent's word`, ...extra });
      } else {
        const uncovered = policySources.filter((s) => !standing.covered_consulted.includes(s));
        if (uncovered.length > 0) {
          checks.push({ check: "search_completeness", verdict: "not_established", offers_relied_on: [], fields_relied_on: fields, reason: `the commitment is valid but does not cover the consultation entries for ${uncovered.join(", ")} (they postdate the lodging)`, ...extra });
        } else {
          checks.push({ check: "search_completeness", verdict: "established", offers_relied_on: [], fields_relied_on: fields, reason: "every policy source has a consultation entry, and the consulted list is inside the valid outside commitment (an entry recorded as unreachable counts as consulted and recorded)", ...extra });
        }
      }
    }
  }

  // ---- C4 payments_stated ----------------------------------------------------
  // A statement check, exempt from the evidence cap: the payments statement
  // is the agent's own word at every level, and committing the offers
  // changes nothing about it. Established whenever the statement is there.
  {
    const fields = ["interests.payments_from_sources"];
    if (!chosen) {
      push("payments_stated", "not_established", [], fields, "the chosen offer is not among the recorded offers");
    } else if (!record.interests || !Array.isArray(record.interests.payments_from_sources)) {
      push("payments_stated", "not_established", [chosen], fields, "the record does not state payments from sources; 'established' for this check means the record states it, and here it does not");
    } else {
      push("payments_stated", "established", [chosen], fields, "the record states payments from sources (an empty list is an affirmative statement that there were none). Established here means stated, at any evidence level, because the statement is the agent's word at every level. It does not mean no payment was omitted: an omitted payment is invisible to this checker");
    }
  }

  // ---- C5 price_provenance_stated --------------------------------------------
  // Same exemption, same reason as payments_stated.
  {
    const fields = ["interests.price_used_buyer_data"];
    const v = record.interests?.price_used_buyer_data;
    if (!chosen) {
      push("price_provenance_stated", "not_established", [], fields, "the chosen offer is not among the recorded offers");
    } else if (!(v === true || v === false || v === "unknown")) {
      push("price_provenance_stated", "not_established", [chosen], fields, "the record does not state whether the price was set using the buyer's data; 'established' for this check means the record states it");
    } else {
      push("price_provenance_stated", "established", [chosen], fields, "the record states whether the price was set using the buyer's data ('unknown' is a statement). Established at any evidence level: the statement is the agent's word at every level");
    }
  }

  // ---- C6 paid_as_quoted -------------------------------------------------------
  // Established requires the merchant-signed outcome artifact to verify:
  // the amount paid and the signed outcome time it is checked against must be
  // carried by the merchant's signature, not stated by the agent.
  {
    const fields = ["outcome.amount_paid", "outcome.attestation", "offers[].total_cost", "choice.chosen_offer_id"];
    const paid = record.outcome?.amount_paid;
    if (!chosen) {
      push("paid_as_quoted", "not_established", [], fields, "the chosen offer is not among the recorded offers");
    } else if (!paid) {
      push("paid_as_quoted", "not_established", [chosen], fields, "the record does not state an amount paid");
    } else if (paid.currency !== chosen.total_cost.currency || paid.amount_minor !== costOf(chosen)) {
      push("paid_as_quoted", "contradicted", [chosen], fields,
        `amount paid ${paid.amount_minor} ${paid.currency} does not equal the chosen offer's total ${costOf(chosen)} ${chosen.total_cost.currency}`);
    } else if (
      outcomeSignatureStatus(record, trust) === "trusted" &&
      outcomeArtifactMismatch(record)?.fields.includes("amount_paid")
    ) {
      // The stated amount matches the quote, but the signed artifact
      // itself records a different amount paid: the signed evidence
      // governs, and the disagreement is reported as a finding
      // (outcome_differs_from_signed_artifact), not as a failed
      // signature.
      const art = outcomeArtifactMismatch(record).artifact;
      push("paid_as_quoted", "contradicted", [chosen], fields,
        `the amount paid as stated equals the chosen offer's total, but the merchant-signed outcome artifact itself records amount paid ${art.amount_minor} ${art.currency || ""}, which differs from both: the signed evidence contradicts paid-as-quoted`);
    } else if (!outcomeAttested(record, trust)) {
      push("paid_as_quoted", "not_established", [chosen], fields, "the amount paid equals the chosen offer's total, but the merchant-signed outcome artifact does not verify (or is absent), so the amount paid rests on the agent's word");
    } else if (!gate([chosen])) {
      push("paid_as_quoted", "not_established", [chosen], fields, "the amount paid equals the chosen offer's total and the outcome artifact verifies, but the chosen offer is only asserted");
    } else {
      push("paid_as_quoted", "established", [chosen], fields, "the amount paid equals the chosen offer's total, and the merchant-signed outcome artifact covering the order reference, amount paid and signed outcome time verifies");
    }
  }

  // ---- Reported findings (not verdicts) ---------------------------------------
  const findings = [];
  // A claimed merchant signature that fails to verify is not the same as a
  // missing one: it is evidence of a false claim, and is reported as such,
  // as well as the offer being treated as asserted.
  for (const o of record.offers || []) {
    if (levels[o.offer_id].signature_failed) {
      findings.push({
        finding: "claimed_signature_failed_verification",
        scope: "offer",
        offer_id: o.offer_id,
        merchant_id: o.merchant_id,
        source_id: o.source_id,
        note: "This offer claimed a merchant signature that does not verify under the auditor's trust input or under the key carried in the record. The offer is treated as asserted, and the failed claim itself is reported: a false attestation claim is evidence about the record, not merely an absence of evidence.",
      });
    }
    if (levels[o.offer_id].signature_unrecognised) {
      findings.push({
        finding: "signed_by_unrecognised_key",
        scope: "offer",
        offer_id: o.offer_id,
        merchant_id: o.merchant_id,
        source_id: o.source_id,
        note: "This offer's signature verifies only under a key carried inside the record. A key supplied by the record under judgement is a hint, not evidence: the offer is treated as asserted. To count, the key must come from the auditor's trust input, resolved from the merchant's own published profile or a pinned list.",
      });
    }
  }
  // The same two reports for the Part 6 outcome artifact.
  {
    const oStatus = outcomeSignatureStatus(record, trust);
    if (oStatus === "record_only") {
      findings.push({
        finding: "signed_by_unrecognised_key",
        scope: "outcome",
        merchant_id: chosen?.merchant_id || null,
        note: "The outcome artifact's signature verifies only under a key carried inside the record. It therefore does not verify for the checker: the committed level is unavailable and paid-as-quoted is not established. To count, the key must come from the auditor's trust input.",
      });
    } else if (oStatus === "failed" && record.outcome?.attestation && record.outcome.attestation.kind !== "none") {
      findings.push({
        finding: "claimed_signature_failed_verification",
        scope: "outcome",
        merchant_id: chosen?.merchant_id || null,
        note: "The outcome artifact claimed a merchant/business signature that does not verify under the auditor's trust input or under the key carried in the record. Reported as a false attestation claim; the artifact counts for nothing.",
      });
    }
    // A verifying artifact whose own fields disagree with the outcome
    // the record states is a different report from a failed signature:
    // the signature may be genuine while the record's statement about
    // the outcome is wrong. Reported whenever the artifact's signature
    // verifies at some level (trusted, or record-carried — in which
    // case the unrecognised-key finding above stands alongside).
    const mismatch = outcomeArtifactMismatch(record);
    if (mismatch && (oStatus === "trusted" || oStatus === "record_only")) {
      findings.push({
        finding: "outcome_differs_from_signed_artifact",
        scope: "outcome",
        merchant_id: chosen?.merchant_id || null,
        differing_fields: mismatch.fields,
        artifact_amount_minor: mismatch.artifact.amount_minor,
        note: `The signed outcome artifact's own fields differ from the outcome stated in Part 6 on: ${mismatch.fields.join(", ")}. The artifact therefore does not support the stated outcome: it cannot anchor the committed level, and where its amount differs, the signed evidence governs paid-as-quoted. This is not a failed signature — the artifact's signature status is reported separately.`,
      });
    }
  }
  if (chosen) {
    const payingSources = new Set((record.interests?.payments_from_sources || []).map((p) => p.from_source_id));
    // Whether the chosen source paid is computed from the chosen offer's
    // source; the record carries no flag for it.
    if (payingSources.has(chosen.source_id)) {
      const unpaidBeater = comparableOffers(record, chosen, trust).find(
        (o) => !payingSources.has(o.source_id) && asGoodOrBetter(o, chosen)
      );
      if (unpaidBeater) {
        findings.push({
          finding: "paid_source_chosen_over_equal_or_better_unpaid",
          chosen_offer_id: chosen.offer_id,
          chosen_source_id: chosen.source_id,
          unpaid_offer_id: unpaidBeater.offer_id,
          unpaid_source_id: unpaidBeater.source_id,
          note: "The chosen source paid the agent or its provider, and an equal or better recorded offer came from a source that paid nothing. Reported as a pattern for a reviewer; it is not a verdict and does not by itself contradict any check." + unstatedNotes([chosen, unpaidBeater]),
        });
      }
    }
  }

  const byName = Object.fromEntries(checks.map((c) => [c.check, c]));
  const pick = (names) => Object.fromEntries(names.map((n) => [n, byName[n]?.verdict]));
  return {
    record_id: record.record_id,
    agent_id: record.agent_id,
    offer_levels: Object.fromEntries(
      Object.entries(levels).map(([id, v]) => [id, { level: v.level, basis: v.basis }])
    ),
    checks,
    // The six checks reported in their two kinds, separately: four
    // evidence checks, which turn on evidence a checker can verify,
    // and two statement checks, which turn on the record stating a
    // fact and pass on the statement's presence at any evidence level.
    evidence_checks: pick(["mandate_fidelity", "best_recorded_offer", "search_completeness", "paid_as_quoted"]),
    statement_checks: pick(["payments_stated", "price_provenance_stated"]),
    findings,
  };
}
