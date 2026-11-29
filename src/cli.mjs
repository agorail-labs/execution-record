#!/usr/bin/env node
// Usage: node src/cli.mjs <record.json> [trust.json]
// The trust input is supplied by the auditor and is NOT part of the
// record: { merchants: { <merchant_id>: { public_key_pem | jwk | ... } } }.
// Without it, no record-carried key counts, so nothing is attested and
// no commitment stands.
import { readFileSync } from "node:fs";
import { checkRecord } from "./checker.mjs";

const [recordPath, trustPath] = process.argv.slice(2);
const record = JSON.parse(readFileSync(recordPath, "utf8"));
const trust = trustPath ? JSON.parse(readFileSync(trustPath, "utf8")) : { merchants: {} };
console.log(JSON.stringify(checkRecord(record, trust), null, 2));
