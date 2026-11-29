#!/usr/bin/env node
// Usage: node src/cli.mjs <record.json> [trust.json] [verified-receipts.json]
// The trust input is supplied by the auditor and is NOT part of the
// record: { merchants: { <merchant_id>: { public_key_pem | jwk | ... } } }.
// Without it, no record-carried key counts, so nothing is attested and
// no commitment stands.
// The third argument is the auditor's verified timestamp receipts file,
// produced by scripts/verify-timestamp.mjs (which runs the openssl
// token check): { verified_timestamp_receipts: [ { digest_hex,
// receipt_time, ... } ] }, or a bare array of receipts. Without a
// verified receipt for a record's commitment digest, the checker does
// not take the commitment's time from the record and the committed
// level is unavailable. Receipts may also be carried inside the trust
// file under the same key.
import { readFileSync } from "node:fs";
import { checkRecord } from "./checker.mjs";

const [recordPath, trustPath, receiptsPath] = process.argv.slice(2);
const record = JSON.parse(readFileSync(recordPath, "utf8"));
const trust = trustPath ? JSON.parse(readFileSync(trustPath, "utf8")) : { merchants: {} };
if (receiptsPath) {
  const raw = JSON.parse(readFileSync(receiptsPath, "utf8"));
  const receipts = Array.isArray(raw) ? raw : raw.verified_timestamp_receipts || [];
  trust.verified_timestamp_receipts = [...(trust.verified_timestamp_receipts || []), ...receipts];
}
console.log(JSON.stringify(checkRecord(record, trust), null, 2));
