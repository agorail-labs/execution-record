#!/usr/bin/env node
// Deterministic runner for the VRP / UCP #812 interoperability fixture.
// Runs this repository's reference checker over the three frozen cases and
// compares the verdicts + findings against each case's frozen
// checker-output.json. Exit 0 iff all three match exactly on verdicts.
// Usage: node interop/vrp-ucp-812/run.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const cli = join(here, '..', '..', 'src', 'cli.mjs');
let fail = 0;
for (const name of ['main', 'successor', 'substitution', 'supersession']) {
  const dir = join(here, 'cases', name);
  const out = execFileSync(process.execPath, [cli, join(dir, 'record.json'), join(dir, 'trust.json')], { encoding: 'utf8' });
  const got = JSON.parse(out);
  const exp = JSON.parse(readFileSync(join(dir, 'checker-output.json'), 'utf8'));
  const same = JSON.stringify(got.evidence_checks) === JSON.stringify(exp.evidence_checks)
    && JSON.stringify(got.statement_checks) === JSON.stringify(exp.statement_checks)
    && JSON.stringify(got.findings) === JSON.stringify(exp.findings);
  console.log(`${same ? 'ok  ' : 'FAIL'} ${name}: ${JSON.stringify(got.evidence_checks)} findings=${got.findings.length}`);
  if (!same) fail++;
}
process.exit(fail ? 1 : 0);
