import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { checkRecord } from "../src/checker.mjs";

const examplesDir = new URL("../examples/", import.meta.url);
const dirs = readdirSync(examplesDir, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort();

assert.ok(dirs.length >= 12, `expected at least 12 conformance cases, found ${dirs.length}`);

for (const dir of dirs) {
  test(dir, () => {
    const record = JSON.parse(readFileSync(new URL(`${dir}/record.json`, examplesDir), "utf8"));
    const expected = JSON.parse(readFileSync(new URL(`${dir}/expected.json`, examplesDir), "utf8"));
    let trust = { merchants: {} };
    try {
      trust = JSON.parse(readFileSync(new URL(`${dir}/trust.json`, examplesDir), "utf8"));
    } catch { /* no trust input: nothing record-carried counts */ }
    const result = checkRecord(record, trust);
    const got = Object.fromEntries(result.checks.map((c) => [c.check, c.verdict]));
    assert.deepEqual(got, expected.checks, `${dir}: verdicts differ`);
    assert.equal(
      result.findings.length > 0,
      expected.finding_expected,
      `${dir}: finding presence differs (got ${JSON.stringify(result.findings)})`
    );
    // Optional: pin WHICH findings fire (and their scope), not just that
    // some finding does. Entries are "name" or "name:scope".
    const keys = result.findings.map((f) => (f.scope ? `${f.finding}:${f.scope}` : f.finding));
    for (const want of expected.findings_must_include || []) {
      assert.ok(
        keys.includes(want) || result.findings.some((f) => f.finding === want),
        `${dir}: expected finding ${want}; got ${JSON.stringify(keys)}`
      );
    }
    for (const banned of expected.findings_must_not_include || []) {
      assert.ok(
        !result.findings.some((f) => f.finding === banned),
        `${dir}: finding ${banned} must not fire; got ${JSON.stringify(keys)}`
      );
    }
    if (expected.output_must_not_include) {
      assert.ok(
        !JSON.stringify(result).includes(expected.output_must_not_include),
        `${dir}: output must not include "${expected.output_must_not_include}"; got: ${JSON.stringify(result)}`
      );
    }
    if (expected.c2_reason_must_include) {
      const c2 = result.checks.find((c) => c.check === "best_recorded_offer");
      assert.ok(
        c2.reason.includes(expected.c2_reason_must_include),
        `${dir}: C2 reason must say it relied on an unstated value (${expected.c2_reason_must_include}); got: ${c2.reason}`
      );
    }
    // Every verdict must name the record it relied on.
    for (const c of result.checks) {
      assert.ok(Array.isArray(c.offers_relied_on) && Array.isArray(c.fields_relied_on) && c.reason.length > 0,
        `${dir}/${c.check}: verdict does not carry its record`);
    }
    // Levels are computed, never declared: no fixture may carry a level field.
    assert.ok(!JSON.stringify(record).includes('"evidence_level"'), `${dir}: record declares an evidence level`);
  });
}
