#!/usr/bin/env node
// check [--text <file>] < record.json
// Prints `accepted`, or one line per refusal and exit 1.
import { readFileSync } from 'node:fs';
import { checkRecord, checkWritten } from '../src/check.mjs';

const args = process.argv.slice(2);
let textFile = null;
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--text') textFile = args[++i];
  else {
    process.stderr.write(`check: unknown argument: ${args[i]}\n`);
    process.exit(2);
  }
}
let record;
try {
  record = JSON.parse(readFileSync(0, 'utf8'));
} catch (e) {
  process.stdout.write(`record: is not JSON\n`);
  process.exit(1);
}
let refusals = checkRecord(record);
if (refusals.length === 0 && textFile) refusals = checkWritten(record, readFileSync(textFile, 'utf8'));
if (refusals.length) {
  process.stdout.write(`${refusals.join('\n')}\n`);
  process.exit(1);
}
process.stdout.write('accepted\n');
