#!/usr/bin/env node
// The documented verification step for a lodged commitment's timestamp
// token. This is the ONLY way a commitment gets a time the checker will
// use: the checker never takes the time from the record.
//
// Usage: node scripts/verify-timestamp.mjs <run-dir> [out-file]
//   <run-dir> must contain: canonical.bin, tsa-token.tsr,
//   freetsa-cacert.pem, freetsa-tsa.crt (the stored token, the exact
//   canonical bytes whose SHA-256 is the commitment digest, and the
//   timestamp authority's certificates).
// It runs: openssl ts -verify -data canonical.bin -in tsa-token.tsr
//            -CAfile freetsa-cacert.pem -untrusted freetsa-tsa.crt
// and requires "Verification: OK"; then reads the token with
// openssl ts -reply -text, checks the message imprint equals the
// SHA-256 of canonical.bin, and writes the auditor's verified
// timestamp receipt (default: <run-dir>/verified-receipts.json):
//   { verified_timestamp_receipts: [ { digest_hex, receipt_time,
//     lodged_with, verification, token_serial } ] }
// Supply that file to the checker as the auditor's input
// (node src/cli.mjs record.json trust.json verified-receipts.json).
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const dir = process.argv[2];
const out = process.argv[3] || `${dir}/verified-receipts.json`;
if (!dir) { console.error("usage: node scripts/verify-timestamp.mjs <run-dir> [out-file]"); process.exit(2); }

const canonical = readFileSync(`${dir}/canonical.bin`);
const digest = createHash("sha256").update(canonical).digest("hex");

import { spawnSync } from "node:child_process";
const v = spawnSync("openssl", ["ts", "-verify", "-data", `${dir}/canonical.bin`,
  "-in", `${dir}/tsa-token.tsr`, "-CAfile", `${dir}/freetsa-cacert.pem`,
  "-untrusted", `${dir}/freetsa-tsa.crt`], { encoding: "utf8" });
const verifyOut = String(v.stdout || "") + String(v.stderr || "");
if (!verifyOut.includes("Verification: OK")) {
  console.error("openssl ts -verify did not return Verification: OK"); process.exit(1);
}

const text = spawnSync("openssl", ["ts", "-reply", "-in", `${dir}/tsa-token.tsr`, "-text"],
  { encoding: "utf8" }).stdout;
const timeMatch = text.match(/Time stamp:\s*(.+)/);
const serialMatch = text.match(/Serial number:\s*(\S+)/);
const rows = text.split("Message data:")[1].split("\n").slice(1, 3)
  .map((row) => (row.split(" - ")[1] || "").split(/\s{2,}/)[0].replace(/[^0-9a-fA-F]/g, "")).join("").toLowerCase();
if (rows !== digest) { console.error(`token imprint ${rows} != sha256(canonical) ${digest}`); process.exit(1); }
const receiptTime = new Date(timeMatch[1].trim()).toISOString().replace(".000Z", "Z");
const receipt = {
  digest_hex: digest,
  receipt_time: receiptTime,
  lodged_with: "FreeTSA (freetsa.org, RFC 3161)",
  verification: "openssl ts -verify -data canonical.bin -in tsa-token.tsr -CAfile freetsa-cacert.pem -untrusted freetsa-tsa.crt -> Verification: OK; message imprint equals SHA-256 of canonical.bin",
  token_serial: serialMatch ? serialMatch[1] : null,
};
writeFileSync(out, JSON.stringify({ verified_timestamp_receipts: [receipt] }, null, 2) + "\n");
console.log(`Verification: OK  digest=${digest}  receipt_time=${receiptTime}  -> ${out}`);
