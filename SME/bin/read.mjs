#!/usr/bin/env node
// read --model <command line> [--print symbols|sentences] < {"texts": [...]}
// Prints one record on standard output, or the refusals and exit 1.
import { readFileSync } from 'node:fs';
import { read, textsOf } from '../src/read.mjs';
import { printRecord, PRINTS } from '../src/print.mjs';
import { unwordedJoins } from '../src/check.mjs';

function fail(line) {
  process.stderr.write(`read: ${line}\n`);
  process.exit(2);
}

const args = process.argv.slice(2);
let model = null;
let how = 'symbols';
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--model') model = args[++i];
  else if (args[i] === '--print') how = args[++i];
  else fail(`unknown argument: ${args[i]}`);
}
if (!model) fail('--model <command line> is required');
if (!PRINTS.includes(how)) fail(`--print takes symbols or sentences, not ${how}`);

let texts;
try {
  texts = textsOf(JSON.parse(readFileSync(0, 'utf8')));
} catch (e) {
  fail(`the input is not {"texts": [...]}: ${e.message}`);
}
let result;
try {
  result = read(texts, model);
} catch (e) {
  fail(e.message);
}
if (result.refusals) {
  for (const line of result.refusals) process.stderr.write(`${line}\n`);
  process.exit(1);
}
process.stdout.write(`${JSON.stringify(printRecord(result.record, how), null, 2)}\n`);
process.stderr.write(`joins stated by no word: ${unwordedJoins(result.record)}\n`);
