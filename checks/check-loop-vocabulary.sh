#!/usr/bin/env bash
# check-loop-vocabulary -- the feedback loop's retired word stays out of the code and the checks (kogaki#1760). The
# loop is named Round, Submission, Verdict, Comment, Binding and Call; the word it replaced is refused as a word or
# inside an identifier, in any case, under src/ and checks/. ALLOWED lists, by file and text, the uses that are not the
# loop's: the names a run written before kogaki#1760 carries (read, never written).
#   (a) the tree passes;
#   (b) a line declaring the word as an identifier, added to src/workflow/judge.mjs, fails naming the file and line;
#   (c) the retired module name written into a file under checks/ fails naming the file and line.
set -u
cd "$(dirname "$0")/.."

node --input-type=module - <<'JS'
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";

const WORD = new RegExp(["at", "tempt"].join(""), "i");
const SELF = "checks/check-loop-vocabulary.sh";
// [file, text]: a line of `file` holding `text` is read with `text` removed.
const ALLOWED = [
  // The names a run or a settings file written before the rename carries, read where the new name is absent.
  ["src/workflow/call-record.mjs", 'dir: "attempts"'], ["src/workflow/call-record.mjs", 'records: "attempt_records"'], ["src/workflow/call-record.mjs", 'firstCallS: "attempt_1_s"'], ["src/workflow/call-record.mjs", 'unitBound: "unit_attempts"'], ["src/workflow/call-record.mjs", 'count: "attempts"'], ["src/workflow/call-record.mjs", 'roundsFile: "attempts.json"'],
  ["src/workflow/judge.mjs", '"brief.unit_attempts": "brief.unit_rounds"'],
];

// Every match under `root`, as `file:line: text`. `files` are repository-relative.
function scan(root, files) {
  const found = [];
  for (const f of files) {
    if (f === SELF) continue;
    const text = readFileSync(join(root, f), "utf8");
    const lines = text.split("\n");
    const allowed = ALLOWED.filter(([af]) => af === f).map(([, t]) => t);
    lines.forEach((line, i) => {
      const rest = allowed.reduce((l, t) => l.split(t).join(""), line);
      if (WORD.test(rest)) found.push(`${f}:${i + 1}: ${line.trim().slice(0, 160)}`);
    });
  }
  return found;
}

const tracked = execFileSync("git", ["ls-files", "--", "src", "checks"], { encoding: "utf8" })
  .split("\n").filter((f) => f && existsSync(f));
const fails = [];

// (a) the tree
const tree = scan(".", tracked);
if (tree.length) fails.push(`(a) the retired loop word is still used:\n  ${tree.join("\n  ")}`);

// (b), (c) the same scan over a copy carrying one added line each
const tmp = mkdtempSync(join(tmpdir(), "loop-vocabulary-"));
const copy = (f, add) => { mkdirSync(join(tmp, dirname(f)), { recursive: true }); writeFileSync(join(tmp, f), readFileSync(f, "utf8") + add); };
const ENGINE = "src/workflow/judge.mjs";
const CHECK = "checks/check-retired-waypoint-names.sh";
copy(ENGINE, `const ${["at", "tempts"].join("")} = 1;\n`);
copy(CHECK, `${["at", "tempt"].join("")}-record\n`);
const engineLine = readFileSync(join(tmp, ENGINE), "utf8").split("\n").length - 1;
const checkLine = readFileSync(join(tmp, CHECK), "utf8").split("\n").length - 1;
const mutated = scan(tmp, [ENGINE, CHECK]);
if (!mutated.some((m) => m.startsWith(`${ENGINE}:${engineLine}: `))) fails.push(`(b) an identifier added to ${ENGINE} was not refused naming ${ENGINE}:${engineLine}: ${JSON.stringify(mutated)}`);
if (!mutated.some((m) => m.startsWith(`${CHECK}:${checkLine}: `))) fails.push(`(c) the retired module name written into ${CHECK} was not refused naming ${CHECK}:${checkLine}: ${JSON.stringify(mutated)}`);
rmSync(tmp, { recursive: true, force: true });

if (fails.length) { for (const f of fails) console.log(`FAIL: ${f}`); process.exit(1); }
console.log(`ok: check-loop-vocabulary -- ${tracked.length} files read, the retired loop word appears only where ALLOWED lists it`);
JS
