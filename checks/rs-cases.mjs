// The cases of checks/check-rs.sh (kogaki#1970, kogaki#1991), each stated in that member's `contract` in
// checks/registry.json: (a) `create` over two Lessons writes the engine's record as one RS file; (b) the engine's
// instruction carries the sources, and the input and each call are kept; (c) a Decision is read by its headline; (d)
// two structures are two candidates, either written by `--reading --apex` with no call; (e) a source no Relation names
// is left out; (f) the engine's refusals stop `form`; (g) a refused argument or an unserved address makes no call; (h)
// a second file of the same name ends `_2`; (i) the `check` verb; (j) `create --statement` (kogaki#1975); (k) the
// engine's record; (l) a Statute (kogaki#1989); (m) the engine missing; (n) the model call; (o) the plan whose rs/ an
// RS file stands in (kogaki#2069). A stub stands in for the
// model binary the engine's model command runs, and a file for the gateway; the engine is the one at SME_HOME, or
// this repository's SME/.
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  existsSync,
  readdirSync,
  rmSync,
  chmodSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { isDeepStrictEqual } from "node:util";
import { pathToFileURL, fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL("..", import.meta.url)));
const repo = resolve(".");
const fails = [];
// Each assertion is one case; the member compares the count with its `case_floor` (kogaki#661).
let cases = 0;
const ok = (cond, msg) => {
  cases++;
  if (!cond) fails.push(msg);
};
const { parseYaml, stringifyYaml } = await import(pathToFileURL(join(repo, "src/yaml.mjs")).href);
const root = mkdtempSync(join(tmpdir(), "rs-"));
// EACH FOLDER OF RS FILES IS THE rs/ OF A PLAN of the cases' own (kogaki#2069), named to `--plan` by the path of the
// plan's file, which no case writes.
const plansDir = join(root, "plans");
let planCount = 0;
const planRs = (label) =>
  join(plansDir, `${String(++planCount).padStart(3, "0")}_${label.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`, "rs");
const planOf = (dir) => join(dirname(dir), "document-plan.yaml");
const rsDir = planRs("p");
const engineHome = process.env.SME_HOME || join(repo, "SME");

// THE SERVED UNITS, a file in place of the gateway.
const L1 = "coding::lesson/costly-checks";
const L2 = "coding::lesson/hour-long-suite";
const D1 = "coding::decision/cut-tests";
const L3 = "coding::lesson/budget-hours";
const J1 = "coding::journey/a-slow-week";
const ST1 = "coding::statute/cut-tests";
const TEXT = {
  [J1]: "The week the suite slowed, the team stopped running it.",
  [L1]: "A check that costs too much is dropped. Then no one runs it.",
  [L2]: "A suite that runs for an hour costs too much.\nThe team cuts it.",
  [D1]: "**We removed Tests to reduce computational costs.** The suite ran for an hour.",
  [L3]: "A budget limits the hours of a check.",
  [ST1]: "**We removed Tests to reduce computational costs.** A Statute's body follows its headline.",
};
const cite = (a, c) => `${a}@${c.repeat(64)}`;
const units = join(root, "units.json");
writeFileSync(
  units,
  JSON.stringify({
    [L1]: { cite: cite(L1, "a"), text: TEXT[L1] },
    [L2]: { cite: cite(L2, "b"), text: TEXT[L2] },
    [D1]: { cite: cite(D1, "c"), text: TEXT[D1] },
    [L3]: { cite: cite(L3, "d"), text: TEXT[L3] },
    [J1]: { cite: cite(J1, "e"), text: TEXT[J1] },
    [ST1]: { cite: cite(ST1, "f"), text: TEXT[ST1] },
  }),
);

// THE STUB: the model binary the engine's model command runs (kogaki#1991), answering in the engine's form as STUB_MODE
// says, counting its calls in STUB_COUNT and keeping the last prompt in STUB_PROMPT. A mode `a>b` answers `a` at the
// first call and `b` after; the mode `die` exits 3.
const stub = join(root, "stub.mjs");
writeFileSync(
  stub,
  `#!/usr/bin/env node
import { readFileSync, appendFileSync, writeFileSync } from "node:fs";
if (process.argv.includes("--version")) { console.log("stub 1"); process.exit(0); }
const prompt = readFileSync(0, "utf8");
appendFileSync(process.env.STUB_COUNT, "x");
writeFileSync(process.env.STUB_PROMPT, prompt);
const n = readFileSync(process.env.STUB_COUNT, "utf8").length;
const [first, then] = process.env.STUB_MODE.split(">");
const mode = n === 1 || !then ? first : then;
if (mode === "die") { process.stderr.write("the stub died\\n"); process.exit(3); }
const at = (text, words, attributes = []) => ({ text, words, attributes });
const role = (name, ...target) => ({ abstraction: { name, context: "A kind of " + name + "." }, target });
const rel = (name, a, b, target, holds) => ({ between: [a, b],
  abstraction: { name, holds: holds || "The {" + a + "} meets the {" + b + "}." }, target });
const said = (text, ...words) => ({ text, words });
const high = (name, x, y, target, holds) => ({ relates: [x, y], abstraction: { name,
  holds: holds || "The {" + x + "} and the {" + y + "} are one cost." }, target });
const joined = (x, y) => ({ relations: [x, y], verdict: "connected", why: "One source states the two together." });
const apart = (x, y) => ({ relations: [x, y], verdict: "not_connected", why: "No source states the " + x + " beside the " + y + "." });
const CHECK = role("verification", at("S1", ["check"], ["costs too much"]), at("S2", ["suite"], ["runs for an hour"]));
const ROLES = [CHECK, role("person", at("S1", ["no one"])), role("group", at("S2", ["team"]))];
const SKIPS = rel("skips", "person", "verification", [said("S1", "no one runs it")]);
const CUTS = rel("cuts", "group", "verification", [said("S1", "is dropped"), said("S2", "cuts")]);
const COSTLY = high("costly", "skips", "cuts", [said("S1"), said("S2")]);
const STATED = [role("verification", at("S1", ["slow check"])), role("group", at("S1", ["team"]))];
const DROPS = rel("drops", "group", "verification", [said("S1", "dropped by")], "The {group} drops the {verification}.");
const RUNS = rel("skips", "person", "verification", [said("S1", "runs it")]);
const READINGS = {
  two: { roles: ROLES, relations: [SKIPS, CUTS, COSTLY], considered: [joined("skips", "cuts")] },
  single: { roles: [role("procedure", at("S1", ["Tests"])), role("expense", at("S1", ["computational costs"]))],
    relations: [rel("trimmed", "procedure", "expense", [said("S1", "removed")],
    "The {procedure} are removed to reduce the {expense}.")], considered: [] },
  stray: { roles: [role("verification", at("S1", ["check"]), at("S2", ["suite"])), ...ROLES.slice(1),
    role("pace", at("S2", ["runs for"])), role("period", at("S2", ["hour"]))],
    relations: [rel("skips", "person", "verification", [said("S1", "no one runs it")],
    "The {person} meets the {verification} for a {period}."), rel("cuts", "group", "verification", [said("S1", "is dropped")]),
    high("costly", "skips", "cuts", [said("S1")]), rel("lasts", "pace", "period", [said("S2", "runs for an hour")])],
    considered: [joined("skips", "cuts"), apart("costly", "lasts")] },
  apart: { roles: [{ ...CHECK, target: [...CHECK.target, at("S3", ["check"])] }, ...ROLES.slice(1),
    role("allowance", at("S3", ["budget"])), role("time_span", at("S3", ["hours"]))],
    relations: [SKIPS, CUTS, COSTLY, rel("limits", "allowance", "time_span", [said("S3", "limits")])],
    considered: [joined("skips", "cuts"), apart("costly", "limits")] },
  "role-in-join": { roles: ROLES, relations: [SKIPS, CUTS,
    high("costly", "skips", "cuts", [said("S1"), said("S2")], "Where the {verification} costs too much, it goes.")],
    considered: [joined("skips", "cuts")] },
  over: { roles: ROLES.slice(0, 2), relations: [SKIPS], considered: [] },
  words: { roles: [role("verification", at("S1", ["widget"])), role("person", at("S1", ["no one"]))],
    relations: [SKIPS], considered: [] },
  stated: { roles: STATED, relations: [DROPS], considered: [] },
  "stated-two": { roles: [...STATED, role("person", at("S1", ["No one"]))], relations: [DROPS, RUNS],
    considered: [apart("drops", "skips")] },
  "stated-high": { roles: [...STATED, role("person", at("S1", ["No one"]))], relations: [DROPS, RUNS,
    { relates: ["drops", "skips"], abstraction: { name: "after", holds: "The {skips} follows the {drops}." },
    target: [said("S1", "after that")] }],
    considered: [joined("drops", "skips")] },
};
console.log(JSON.stringify({ result: JSON.stringify(READINGS[mode]) }));
`,
);
chmodSync(stub, 0o755);

const count = join(root, "count");
const promptFile = join(root, "prompt.txt");
const env = (mode, extra) => ({
  ...process.env,
  KOGAKI_JUDGE_CLI: stub,
  KOGAKI_RS_RUNS: join(root, "runs"),
  KOGAKI_RS_UNITS: units,
  STUB_COUNT: count,
  STUB_PROMPT: promptFile,
  STUB_MODE: mode,
  ...extra,
});
// An act over the plan whose rs/ is `dir`: `create` is given that plan, and `check` naming no file checks its rs/.
// `out` is the output before the last line, which names the page drawn or says why none was, `page`.
const PAGE_LINE = /(^|\n)((page: not drawn[^\n]*)|([^\n]*dossier\.html))\n$/;
const rs = (args, mode = "two", dir = rsDir, extra = {}) => {
  writeFileSync(count, "");
  const [verb, ...rest] = args;
  const given =
    verb === "create"
      ? [verb, "--plan", planOf(dir), ...rest]
      : verb === "check" && !rest.length
        ? [verb, "--plan", planOf(dir)]
        : args;
  const r = spawnSync(process.execPath, ["src/rs.mjs", ...given], {
    encoding: "utf8",
    timeout: 60000,
    env: env(mode, extra),
  });
  const m = r.status === 0 ? PAGE_LINE.exec(r.stdout) : null;
  const out = m ? r.stdout.slice(0, m.index + m[1].length) : r.stdout;
  return { status: r.status, out, page: m ? m[2] : null, err: r.stderr, calls: readFileSync(count, "utf8").length };
};
const files = () => (existsSync(rsDir) ? readdirSync(rsDir).sort() : []);
const readFile = (name) => parseYaml(readFileSync(join(rsDir, name), "utf8"), name);

// (a) TWO LESSONS, ONE RELATION OVER TWO: one reading through the engine, one file named after the top Relation.
const a = rs(["create", L1, L2]);
ok(a.status === 0, `(a) create exited ${a.status}: ${a.out}${a.err}`);
ok(a.calls === 1, `(a) create made ${a.calls} call(s), not 1`);
ok(isDeepStrictEqual(files(), ["costly.yaml"]), `(a) rs/ does not hold costly.yaml alone: ${files()}`);
const fa = existsSync(join(rsDir, "costly.yaml")) ? readFile("costly.yaml") : {};
ok(
  isDeepStrictEqual(Object.keys(fa), ["sources", "roles", "relations", "considered"]),
  `(a) the file does not hold the four keys alone: ${Object.keys(fa)}`,
);
ok(
  isDeepStrictEqual(fa.sources, [
    { id: "S1", cite: cite(L1, "a"), text: TEXT[L1] },
    { id: "S2", cite: cite(L2, "b"), text: TEXT[L2] },
  ]),
  `(a) the sources are not the two Lessons at their cites with their whole texts: ${JSON.stringify(fa.sources)}`,
);
ok(
  isDeepStrictEqual(
    (fa.roles || []).map((r) => [r.id, r.abstraction.name, r.target.map((e) => e.text)]),
    [
      ["r_1", "verification", ["S1", "S2"]],
      ["r_2", "person", ["S1"]],
      ["r_3", "group", ["S2"]],
    ],
  ),
  `(a) the Roles are not the engine's, one Target entry per source that speaks of them: ${JSON.stringify(fa.roles)}`,
);
ok(
  isDeepStrictEqual(fa.relations, [
    {
      id: "c_1",
      between: ["r_2", "r_1"],
      abstraction: { name: "skips", holds: "The {r_2} meets the {r_1}." },
      target: [{ text: "S1", words: ["no one runs it"] }],
    },
    {
      id: "c_2",
      between: ["r_3", "r_1"],
      abstraction: { name: "cuts", holds: "The {r_3} meets the {r_1}." },
      target: [
        { text: "S1", words: ["is dropped"] },
        { text: "S2", words: ["cuts"] },
      ],
    },
    {
      id: "c_3",
      relates: ["c_1", "c_2"],
      abstraction: {
        name: "costly",
        holds: "The {c_1} and the {c_2} are one cost.",
      },
      target: [
        { text: "S1", words: [] },
        { text: "S2", words: [] },
      ],
    },
  ]),
  `(a) the Relations are not the engine's three, with its ids: ${JSON.stringify(fa.relations)}`,
);
ok(
  isDeepStrictEqual(fa.considered, [
    { relations: ["c_1", "c_2"], verdict: "connected", why: "One source states the two together." },
  ]),
  `(a) the file does not keep the engine's considered row: ${JSON.stringify(fa.considered)}`,
);
const aLines = a.out.trim().split("\n");
ok(
  isDeepStrictEqual(aLines, [
    `written: ${join(rsDir, "costly.yaml")}`,
    "apex: c_3 The skips and the cuts are one cost.",
    "depth: 2",
    `source: S1 ${cite(L1, "a")}`,
    `source: S2 ${cite(L2, "b")}`,
  ]),
  `(a) create does not print written, apex, depth and two source lines: ${JSON.stringify(aLines)}`,
);
ok(readFileSync(join(rsDir, "costly.yaml"), "utf8").startsWith("# "), "(a) the file does not open with a comment");
ok(
  existsSync(join(root, "runs")) && readdirSync(join(root, "runs")).length === 1,
  "(a) the reading was not kept under the runs root",
);

// (b) THE ENGINE'S INSTRUCTION carries the two sources' texts; the texts handed over and each call are kept.
const prompt = readFileSync(promptFile, "utf8");
ok(
  prompt.includes(JSON.stringify(TEXT[L1])) && prompt.includes(JSON.stringify(TEXT[L2])),
  "(b) the instruction does not carry the two sources' texts",
);
const enginePrompt = readFileSync(join(engineHome, "prompt", "read.prompt"), "utf8").split("\n")[0];
ok(enginePrompt && prompt.startsWith(enginePrompt), "(b) the call's text is not the engine's prompt/read.prompt");
{
  const runs = join(root, "runs");
  const first = join(runs, readdirSync(runs).sort()[0]);
  const input = JSON.parse(readFileSync(join(first, "input.json"), "utf8"));
  ok(
    isDeepStrictEqual(input, {
      texts: [
        { id: "S1", text: TEXT[L1] },
        { id: "S2", text: TEXT[L2] },
      ],
    }),
    `(b) the input kept is not the two texts with no cite: ${JSON.stringify(input)}`,
  );
  ok(
    readFileSync(join(first, "call-1", "prompt.txt"), "utf8") === prompt &&
      JSON.parse(readFileSync(join(first, "call-1", "answer.txt"), "utf8")).result.startsWith("{"),
    "(b) call-1/ does not keep the call's prompt.txt and answer.txt",
  );
}

// (c) A DECISION IS READ BY ITS HEADLINE, and one Relation among two Roles is written at depth 1.
const c = rs(["create", D1], "single");
ok(c.status === 0 && c.out.includes("\ndepth: 1\n"), `(c) create did not print depth: 1: ${c.status} ${c.out}${c.err}`);
const fc = existsSync(join(rsDir, "trimmed.yaml")) ? readFile("trimmed.yaml") : { sources: [] };
ok(
  isDeepStrictEqual(fc.sources, [
    { id: "S1", cite: cite(D1, "c"), text: "We removed Tests to reduce computational costs." },
  ]),
  `(c) the Decision's source is not its headline: ${JSON.stringify(fc.sources)}`,
);

// (d) TWO STRUCTURES ARE TWO CANDIDATES: one call, nothing written, both printed, the larger first; then each is
// written from the kept reading with no call, holding only the Units it adopts and the considered rows within it, and
// under `discarded` the other candidate's top Relation: its name, depth, sentence, words, Roles, the Relations under it
// and the reading's reason it joined no other.
{
  const dir = planRs("candidates");
  const inDir = () => (existsSync(dir) ? readdirSync(dir).sort() : []);
  const r = rs(["create", L1, L2, L3], "apart", dir);
  const lines = r.out.trim().split("\n");
  ok(r.status === 0 && r.calls === 1 && inDir().length === 0, `(d) ${r.status} ${r.calls} call(s) ${inDir()} ${r.out}`);
  ok(
    lines[0] === "candidates: 2" && /^reading: \S+$/.test(lines[1] || ""),
    `(d) no candidates and reading lines: ${r.out}`,
  );
  const stamp = (lines[1] || "").slice("reading: ".length);
  ok(
    isDeepStrictEqual(lines.slice(2), [
      "1: costly: The skips and the cuts are one cost.",
      "\tdepth: 2",
      `\tadopts: ${cite(L1, "a")}`,
      `\tadopts: ${cite(L2, "b")}`,
      "\tleaves out: 1",
      "\tunder: skips: The person meets the verification.",
      "\tunder: cuts: The group meets the verification.",
      "2: limits: The allowance meets the time_span.",
      "\tdepth: 1",
      `\tadopts: ${cite(L3, "d")}`,
      "\tleaves out: 2",
      "not joined: costly, limits: No source states the costly beside the limits.",
    ]),
    `(d) the two candidates and the one not joined line are not printed in order: ${r.out}`,
  );
  const kept = existsSync(join(root, "runs", stamp, "reading.json"))
    ? JSON.parse(readFileSync(join(root, "runs", stamp, "reading.json"), "utf8"))
    : {};
  ok(
    isDeepStrictEqual(kept.considered, [
      { relations: ["c_1", "c_2"], verdict: "connected", why: "One source states the two together." },
      { relations: ["c_3", "c_4"], verdict: "not_connected", why: "No source states the costly beside the limits." },
    ]),
    `(d) reading.json does not hold the engine's considered: ${JSON.stringify(kept.considered)}`,
  );
  const one = rs(["create", "--reading", stamp, "--apex", "1"], "apart", dir);
  ok(one.status === 0 && one.calls === 0, `(d) --apex 1: ${one.status} ${one.calls} call(s) ${one.out}${one.err}`);
  ok(isDeepStrictEqual(inDir(), ["costly.yaml"]), `(d) --apex 1 did not write costly.yaml alone: ${inDir()}`);
  const f1 = inDir().includes("costly.yaml") ? parseYaml(readFileSync(join(dir, "costly.yaml"), "utf8"), "c") : {};
  ok(
    isDeepStrictEqual(
      (f1.sources || []).map((x) => x.id),
      ["S1", "S2"],
    ) && !(f1.roles || []).some((x) => x.target.some((e) => e.text === "S3")),
    `(d) --apex 1 holds a source or a Target entry of the third Lesson: ${JSON.stringify(f1)}`,
  );
  const { discarded: d1, ...f1Kept } = f1;
  ok(
    isDeepStrictEqual(f1Kept, fa) && f1.considered.length === 1,
    `(d) --apex 1 is not, but for discarded, the file written over the two Lessons alone: ${JSON.stringify(f1)}`,
  );
  const dWhy = "No source states the costly beside the limits.";
  ok(
    isDeepStrictEqual(Object.keys(f1).at(-1), "discarded") &&
      isDeepStrictEqual(d1, [
        {
          name: "limits",
          depth: 1,
          sentence: "The allowance meets the time_span.",
          words: ["limits"],
          roles: [
            { name: "allowance", words: ["budget"] },
            { name: "time_span", words: ["hours"] },
          ],
          why: dWhy,
        },
      ]),
    `(d) --apex 1 does not keep the other top Relation under discarded, the file's last key: ${JSON.stringify(d1)}`,
  );
  ok(!Object.hasOwn(fa, "discarded"), "(d) a file whose reading gave one top Relation carries discarded");
  ok(
    isDeepStrictEqual(one.out.trim().split("\n"), [
      `written: ${join(dir, "costly.yaml")}`,
      "apex: c_3 The skips and the cuts are one cost.",
      "depth: 2",
      `source: S1 ${cite(L1, "a")}`,
      `source: S2 ${cite(L2, "b")}`,
      `left out: ${cite(L3, "d")}`,
      "discarded: limits: The allowance meets the time_span.",
    ]),
    `(d) --apex 1 does not print written, apex, depth, two sources, one left out and one discarded: ${one.out}`,
  );
  const first = readFileSync(join(dir, "costly.yaml"), "utf8");
  const two = rs(["create", "--reading", stamp, "--apex", "2"], "apart", dir);
  const f2 = existsSync(join(dir, "limits.yaml")) ? parseYaml(readFileSync(join(dir, "limits.yaml"), "utf8"), "l") : {};
  ok(
    two.status === 0 &&
      two.calls === 0 &&
      isDeepStrictEqual(f2.sources, [{ id: "S1", cite: cite(L3, "d"), text: TEXT[L3] }]) &&
      isDeepStrictEqual(f2.relations, [
        {
          id: "c_1",
          between: ["r_1", "r_2"],
          abstraction: { name: "limits", holds: "The {r_1} meets the {r_2}." },
          target: [{ text: "S1", words: ["limits"] }],
        },
      ]) &&
      isDeepStrictEqual(f2.considered, []),
    `(d) --apex 2 does not write one source, one Relation and no considered row: ${two.out}${two.err} ${JSON.stringify(f2)}`,
  );
  ok(
    isDeepStrictEqual(f2.discarded, [
      {
        name: "costly",
        depth: 2,
        sentence: "The skips and the cuts are one cost.",
        words: [],
        roles: [
          { name: "verification", words: ["check", "suite"] },
          { name: "person", words: ["no one"] },
          { name: "group", words: ["team"] },
        ],
        under: [
          { name: "skips", sentence: "The person meets the verification.", words: ["no one runs it"] },
          { name: "cuts", sentence: "The group meets the verification.", words: ["is dropped", "cuts"] },
        ],
        why: dWhy,
      },
    ]) && two.out.trim().split("\n").at(-1) === "discarded: costly: The skips and the cuts are one cost.",
    `(d) --apex 2 does not keep the first candidate, its Roles and the two Relations under it: ${JSON.stringify(f2.discarded)} ${two.out}`,
  );
  ok(readFileSync(join(dir, "costly.yaml"), "utf8") === first, "(d) --apex 2 changed the first file");
  // `check` reads a file carrying `discarded`, and refuses one whose entry lacks a declared key or carries another.
  const dAt = join(dir, "costly.yaml");
  ok(rs(["check", dAt]).status === 0, `(d) check refuses a file carrying discarded: ${rs(["check", dAt]).out}`);
  for (const [label, mutate, names] of [
    ["discarded-no-sentence", (f) => delete f.discarded[0].sentence, ["the `discarded` entry 1 carries no `sentence`"]],
    ["discarded-stray-key", (f) => (f.discarded[0].note = "x"), ["the `discarded` entry 1 carries the key `note`"]],
    ["discarded-no-list", (f) => (f.discarded = "limits"), ["`discarded` is not a list"]],
  ]) {
    const f = parseYaml(first, "c");
    if (Array.isArray(f.discarded)) mutate(f);
    const at = join(root, `${label}.yaml`);
    writeFileSync(at, stringifyYaml(f));
    const x = rs(["check", at]);
    ok(
      x.status === 1 && x.out.startsWith(`refused: ${at}`) && names.every((n) => x.out.includes(n)),
      `(d) ${label}: check did not refuse naming the file and ${names.join(", ")}: ${x.status} ${x.out}`,
    );
  }
  for (const [label, args] of [
    ["a stamp no reading is kept under", ["--reading", "2000-01-01T00-00-00-000Z", "--apex", "1"]],
    ["a number no candidate has", ["--reading", stamp, "--apex", "3"]],
    ["an address beside --reading", ["--reading", stamp, "--apex", "1", L1]],
  ]) {
    const before = inDir();
    const x = rs(["create", ...args], "apart", dir);
    ok(
      x.status === 1 && x.out.startsWith("stopped: arguments\n") && x.calls === 0 && isDeepStrictEqual(inDir(), before),
      `(d) ${label}: ${x.status} ${x.calls} call(s) ${x.out}`,
    );
  }
}

// (d) A RELATION WHOSE SENTENCE WRITES OTHER THAN ITS TWO is the engine's refusal: a Relation between two Roles writing
// a third Role, and a Relation between two Relations writing a Role, each stop `form` after three calls naming the
// Relation and what it wrote, and nothing is written.
for (const [mode, names] of [
  ["stray", ['c_1 abstraction.holds: writes in braces other than its two: "r_5"']],
  [
    "role-in-join",
    [
      "c_3 abstraction.holds: does not write {c_1}",
      'c_3 abstraction.holds: writes in braces other than its two: "verification"',
    ],
  ],
]) {
  const dir = planRs(mode);
  const x = rs(["create", L1, L2], mode, dir);
  ok(
    x.status === 1 &&
      x.calls === 3 &&
      x.out.startsWith("stopped: form\n") &&
      names.every((n) => x.out.includes(n)) &&
      !existsSync(dir),
    `(d) ${mode}: the reading did not stop form naming ${names.join(", ")}: ${x.status} ${x.calls} call(s) ${x.out}${x.err}`,
  );
}

// (e) A SOURCE NO RELATION'S TARGET NAMES is left out of the one candidate, which is written at once.
{
  const dir = planRs("over");
  const r = rs(["create", L1, L2], "over", dir);
  const f = existsSync(join(dir, "skips.yaml")) ? parseYaml(readFileSync(join(dir, "skips.yaml"), "utf8"), "o") : {};
  ok(
    r.status === 0 &&
      r.calls === 1 &&
      isDeepStrictEqual(
        (f.sources || []).map((x) => x.cite),
        [cite(L1, "a")],
      ),
    `(e) the file was not written with the one source: ${r.status} ${r.out}${r.err}`,
  );
  ok(
    r.out
      .split("\n")
      .filter((l) => l.startsWith("left out: "))
      .join("|") === `left out: ${cite(L2, "b")}`,
    `(e) one left out line naming S2's cite is not printed: ${r.out}`,
  );
}

// (f) A READING THE ENGINE REFUSES three times stops `form` with the engine's lines; Kogaki asks no fourth time.
{
  const before = files();
  const r = rs(["create", L1, L2], "words");
  ok(
    r.status === 1 && r.out.startsWith("stopped: form\n") && r.out.includes('does not occur in the text: "widget"'),
    `(f) words: did not stop form with the engine's refusal: ${r.out}`,
  );
  ok(r.calls === 3 && isDeepStrictEqual(files(), before), `(f) words: ${r.calls} call(s), or a file was written`);
}
{
  const r = rs(["create", "--name", "mended", L1, L2], "words>two");
  ok(r.status === 0 && r.calls === 2 && existsSync(join(rsDir, "mended.yaml")), `(f) mended: ${r.calls} ${r.out}`);
}

// (g) A REFUSED ARGUMENT OR AN UNSERVED ADDRESS: no call, nothing written.
for (const [label, args, key] of [
  ["no address", [], "arguments"],
  ["an address twice", [L1, L1], "arguments"],
  ["a journey address", [L1, "coding::journey/a-path"], "arguments"],
  ["a --name whose file exists", ["--name", "mended", L1], "arguments"],
  ["an unserved address", [L1, "coding::lesson/not-there"], "not-served"],
]) {
  const before = files();
  const r = rs(["create", ...args]);
  ok(
    r.status === 1 && r.out.startsWith(`stopped: ${key}\n`) && r.calls === 0 && isDeepStrictEqual(files(), before),
    `(g) ${label}: ${r.status} ${r.calls} call(s) ${r.out}`,
  );
}
{
  const r = rs(["create", L1, "coding::lesson/not-there"]);
  ok(r.out.includes("coding::lesson/not-there"), `(g) not-served does not name the address: ${r.out}`);
}

// (h) A SECOND FILE OF THE SAME NAME ends `_2`, and the first is left as it was.
{
  const first = readFileSync(join(rsDir, "costly.yaml"), "utf8");
  const r = rs(["create", L1, L2]);
  ok(r.status === 0 && existsSync(join(rsDir, "costly_2.yaml")), `(h) no costly_2.yaml: ${r.out}`);
  ok(readFileSync(join(rsDir, "costly.yaml"), "utf8") === first, "(h) the first file changed");
}

// (i) THE CHECK VERB over the written files, and over files edited by hand: the engine's lines, then Kogaki's own.
{
  const r = rs(["check"]);
  const lines = r.out.trim().split("\n");
  ok(r.status === 0 && lines.length === files().length, `(i) check did not pass every file: ${r.status} ${r.out}`);
  ok(
    lines.includes(
      `${join(rsDir, "costly.yaml")}\tapex c_3\tThe skips and the cuts are one cost.\tdepth 2\t2 sources, 3 roles, 3 relations`,
    ),
    `(i) check does not print the ApexRelation, depth and counts: ${r.out}`,
  );
  const edited = (label, mutate) => {
    const f = readFile("costly.yaml");
    mutate(f);
    const at = join(root, `${label}.yaml`);
    writeFileSync(at, stringifyYaml(f));
    return { at, r: rs(["check", at]) };
  };
  for (const [label, mutate, names] of [
    [
      "second-top",
      (f) => {
        f.relations.push({
          id: "c_4",
          between: ["r_2", "r_3"],
          abstraction: { name: "more", holds: "The {r_2} sees the {r_3}." },
          target: [{ text: "S2", words: ["cuts"] }],
        });
        f.considered.push({ relations: ["c_3", "c_4"], verdict: "not_connected", why: "Two." });
      },
      ["c_3, c_4", "are each named by no other; one is"],
    ],
    ["names-nothing", (f) => (f.relations[2].relates = ["c_1", "c_9"]), ["c_3 relates: names no Relation", "c_9"]],
    ["id-form", (f) => (f.relations[2].id = "h_1"), ["h_1 id: is not of the form c_<n>"]],
    [
      "role-in-join",
      (f) => (f.relations[2].abstraction.holds = "Where the {r_1} costs too much, the {c_1} and the {c_2} go."),
      ['c_3 abstraction.holds: writes in braces other than its two: "r_1"'],
    ],
    [
      "second-sentence",
      (f) => (f.relations[2].abstraction.holds_over_relations = "The {c_1} and the {c_2} are one cost."),
      ['c_3 abstraction: carries a key the form does not declare: "holds_over_relations"'],
    ],
    ["extra-key", (f) => (f.note = "x"), ["carries the key `note`, which it does not declare"]],
  ]) {
    const { at, r } = edited(label, mutate);
    ok(
      r.status === 1 && r.out.startsWith(`refused: ${at}`) && names.every((x) => r.out.includes(x)),
      `(i) ${label}: check did not refuse naming the file and ${names.join(", ")}: ${r.status} ${r.out}`,
    );
  }
  const { r: rw } = edited("reworded", (f) => {
    f.relations[0].abstraction.holds = "Nobody reaches for the {r_1}, said the {r_2}.";
    f.roles[0].abstraction.context = "A kind of trial that costs.";
  });
  ok(rw.status === 0, `(i) a holds and a context reworded by hand are refused: ${rw.out}`);
}

// (j) A WRITTEN STATEMENT (kogaki#1975): the statement alone is handed to the engine, under S1, and the cites of the
// Units named beside it are kept under `rests_on`.
{
  const STATEMENT = "A slow check is dropped by the team.\nNo one runs it after that.";
  const said = join(root, "statement.txt");
  writeFileSync(said, `\n${STATEMENT}\n\n`);
  const dir = planRs("statement");
  const inDir = () => (existsSync(dir) ? readdirSync(dir).sort() : []);
  const at = (n) => parseYaml(readFileSync(join(dir, n), "utf8"), n);
  const lastInput = () => {
    const runs = join(root, "runs");
    const last = readdirSync(runs).sort().at(-1);
    return JSON.parse(readFileSync(join(runs, last, "input.json"), "utf8"));
  };
  const r = rs(["create", "--statement", said, "--name", "x", L1, J1], "stated", dir);
  ok(r.status === 0 && r.calls === 1, `(j) create --statement: ${r.status} ${r.calls} call(s) ${r.out}${r.err}`);
  ok(
    isDeepStrictEqual(lastInput(), { texts: [{ id: "S1", text: STATEMENT }] }),
    `(j) the engine's input is not the one text S1 holding the statement: ${JSON.stringify(lastInput())}`,
  );
  const handed = readFileSync(promptFile, "utf8");
  ok(
    !handed.includes(TEXT[L1]) && !handed.includes(TEXT[J1]),
    "(j) the instruction carries a Unit's text beside the statement",
  );
  ok(isDeepStrictEqual(inDir(), ["x.yaml"]), `(j) rs/ does not hold x.yaml alone: ${inDir()}`);
  const fx = inDir().includes("x.yaml") ? at("x.yaml") : {};
  ok(
    isDeepStrictEqual(Object.keys(fx), ["sources", "roles", "relations", "considered", "rests_on"]),
    `(j) the file does not hold the four keys and rests_on: ${Object.keys(fx)}`,
  );
  ok(
    isDeepStrictEqual(fx.sources, [{ id: "S1", text: STATEMENT }]),
    `(j) the sources are not S1 with the statement and no cite: ${JSON.stringify(fx.sources)}`,
  );
  ok(
    isDeepStrictEqual(fx.rests_on, [cite(L1, "a"), cite(J1, "e")]),
    `(j) rests_on is not the two cites in the order given: ${JSON.stringify(fx.rests_on)}`,
  );
  ok(
    isDeepStrictEqual(r.out.trim().split("\n"), [
      `written: ${join(dir, "x.yaml")}`,
      "apex: c_1 The group drops the verification.",
      "depth: 1",
      "source: S1 statement",
      `rests on: ${cite(L1, "a")}`,
      `rests on: ${cite(J1, "e")}`,
    ]),
    `(j) create --statement does not print written, apex, depth, the statement and two rests on lines: ${r.out}`,
  );
  ok(
    /^# [^\n]*statement/.test(inDir().includes("x.yaml") ? readFileSync(join(dir, "x.yaml"), "utf8") : ""),
    "(j) the file's head comment does not say it was read from a statement",
  );

  const bare = rs(["create", "--statement", said, "--name", "y"], "stated", dir);
  const fy = inDir().includes("y.yaml") ? at("y.yaml") : {};
  ok(
    bare.status === 0 && isDeepStrictEqual(fy.rests_on, []) && !bare.out.includes("rests on:"),
    `(j) with no address rests_on is not empty, or a rests on line is printed: ${bare.out}${bare.err}`,
  );

  const twoDir = planRs("statement-two");
  const two = rs(["create", "--statement", said, L1], "stated-two", twoDir);
  const twoLines = two.out.trim().split("\n");
  ok(
    two.status === 0 && two.calls === 1 && twoLines[0] === "candidates: 2" && !existsSync(twoDir),
    `(j) two Relations no other names are not two candidates with nothing written: ${two.out}`,
  );
  const stamp = (twoLines[1] || "").slice("reading: ".length);
  const chosen = rs(["create", "--reading", stamp, "--apex", "2"], "stated-two", twoDir);
  const fc = existsSync(join(twoDir, "skips.yaml"))
    ? parseYaml(readFileSync(join(twoDir, "skips.yaml"), "utf8"), "s")
    : {};
  ok(
    chosen.status === 0 &&
      chosen.calls === 0 &&
      isDeepStrictEqual(fc.sources, [{ id: "S1", text: STATEMENT }]) &&
      isDeepStrictEqual(fc.rests_on, [cite(L1, "a")]) &&
      isDeepStrictEqual(fc.considered, []) &&
      Array.isArray(fc.discarded) &&
      fc.discarded.length === 1 &&
      Object.keys(fc).at(-1) === "discarded",
    `(j) --apex 2 does not write S1, the same rests_on, no considered row and the other top Relation: ${chosen.out}${chosen.err} ${JSON.stringify(fc)}`,
  );

  const empty = join(root, "empty.txt");
  writeFileSync(empty, " \n\n");
  for (const [label, args, key] of [
    ["an unserved address", ["--statement", said, "coding::lesson/not-there"], "not-served"],
    ["--statement naming no file", ["--statement"], "arguments"],
    ["--statement naming a path that is no file", ["--statement", join(root, "absent.txt")], "arguments"],
    ["a statement file with no text", ["--statement", empty], "arguments"],
    ["--statement given twice", ["--statement", said, "--statement", said], "arguments"],
    ["an address of a Rule", ["--statement", said, "coding::rule/a-rule"], "arguments"],
  ]) {
    const before = inDir();
    const x = rs(["create", ...args], "stated", dir);
    ok(
      x.status === 1 && x.out.startsWith(`stopped: ${key}\n`) && x.calls === 0 && isDeepStrictEqual(inDir(), before),
      `(j) ${label}: ${x.status} ${x.calls} call(s) ${x.out}`,
    );
  }
  ok(!Object.hasOwn(fa, "rests_on"), "(j) the file create writes over Lessons carries rests_on");

  const mixed = (label, from, mutate) => {
    const f = parseYaml(readFileSync(from, "utf8"), label);
    mutate(f);
    const path = join(root, `${label}.yaml`);
    writeFileSync(path, stringifyYaml(f));
    return { path, r: rs(["check", path]) };
  };
  const xPath = join(dir, "x.yaml");
  for (const [label, mutate, says] of [
    ["cite-beside", (f) => (f.sources[0].cite = cite(L1, "a")), "carries a cite beside `rests_on`"],
    ["no-cite", (f) => delete f.rests_on, "carries no cite, and the file carries no `rests_on`"],
    ["two-sources", (f) => f.sources.push({ id: "S2", text: "More." }), "stands beside 2 sources"],
    ["bad-cite", (f) => (f.rests_on = ["coding::lesson/costly-checks"]), "is not <address>@<hash>"],
  ]) {
    const { path, r: m } = mixed(label, xPath, mutate);
    ok(
      m.status === 1 && m.out.includes(path) && m.out.includes(says),
      `(j) readRs does not refuse ${label} naming the file: ${m.status} ${m.out}`,
    );
  }
  const both = rs(["check", xPath, join(rsDir, "costly.yaml")]);
  ok(
    both.status === 0 &&
      isDeepStrictEqual(both.out.trim().split("\n"), [
        `${xPath}\tapex c_1\tThe group drops the verification.\tdepth 1\t1 sources, 2 roles, 1 relations`,
        `${join(rsDir, "costly.yaml")}\tapex c_3\tThe skips and the cuts are one cost.\tdepth 2\t2 sources, 3 roles, 3 relations`,
      ]),
    `(j) check does not print one line for a file of each form: ${both.status} ${both.out}`,
  );
}

// (k) THE ENGINE'S RECORD (kogaki#1984, kogaki#1991): one Relation between two Roles and an empty `considered` write a
// file of depth 1; over a statement, a Relation between Relations carries both sentences and its considered row.
{
  const dir = planRs("single");
  const r = rs(["create", D1], "single", dir);
  const f = existsSync(join(dir, "trimmed.yaml"))
    ? parseYaml(readFileSync(join(dir, "trimmed.yaml"), "utf8"), "t")
    : {};
  ok(
    r.status === 0 &&
      r.out.includes("\ndepth: 1\n") &&
      isDeepStrictEqual(Object.keys(f), ["sources", "roles", "relations", "considered"]) &&
      isDeepStrictEqual(f.considered, []),
    `(k) one Relation between two Roles and an empty considered did not write a file of depth 1: ${r.out}`,
  );
}
{
  const said = join(root, "statement-high.txt");
  writeFileSync(said, "A slow check is dropped by the team.\nNo one runs it after that.\n");
  const dir = planRs("statement-high");
  const r = rs(["create", "--statement", said, "--name", "x"], "stated-high", dir);
  ok(r.status === 0 && r.calls === 1, `(k) create --statement over a Relation between Relations: ${r.status} ${r.out}`);
  const f = existsSync(join(dir, "x.yaml")) ? parseYaml(readFileSync(join(dir, "x.yaml"), "utf8"), "x") : {};
  const third = (f.relations || [])[2] || { abstraction: {} };
  ok(
    third.id === "c_3" &&
      third.abstraction.holds === "The {c_2} follows the {c_1}." &&
      isDeepStrictEqual(Object.keys(third.abstraction), ["name", "holds"]) &&
      isDeepStrictEqual(f.considered, [
        { relations: ["c_1", "c_2"], verdict: "connected", why: "One source states the two together." },
      ]),
    `(k) x.yaml's third Relation is not c_3 with one sentence over its two Relations, or the file lacks its considered row: ${JSON.stringify(f)}`,
  );
}
ok(
  !existsSync("prompts/structure-mapping/read.prompt") &&
    !existsSync("src/structure-mapping/read.mjs") &&
    !existsSync("prompts/rs/read.prompt"),
  "(k) Kogaki's own reader, src/structure-mapping/read.mjs or prompts/structure-mapping/read.prompt, or prompts/rs/read.prompt exists",
);
{
  const walk = (d) =>
    readdirSync(d, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)],
    );
  const naming = walk("src").filter((f) =>
    /structure-mapping\/read\.(mjs|prompt)|rs\/read\.prompt/.test(readFileSync(f, "utf8")),
  );
  ok(!naming.length, `(k) a file under src/ names a removed reader: ${naming}`);
}
for (const [file, digest] of [
  [
    "prompts/structure-mapping/read-structure.prompt",
    "4a939bd7dd7c76d637faafdadb2ba3424b34495bad94e782aa6c59b3e8b30e2c",
  ],
  ["prompts/brief/apex.prompt", "22e950687ccc17172955a3780af2947e4d2b854090e8700c2a782ea3d7b25fec"],
])
  ok(createHash("sha256").update(readFileSync(file)).digest("hex") === digest, `(k) ${file} changed`);

// (l) A STATUTE (kogaki#1989) is read by its headline, rests a statement, is cited by a file `check` passes, and is
// named among the accepted forms.
{
  const dir = planRs("statute");
  const at = (n) => parseYaml(readFileSync(join(dir, n), "utf8"), n);
  const r = rs(["create", ST1], "single", dir);
  ok(
    r.status === 0 && r.calls === 1 && r.out.includes("\ndepth: 1\n"),
    `(l) create over a Statute did not make one call and print depth: 1: ${r.status} ${r.calls} ${r.out}${r.err}`,
  );
  ok(
    readFileSync(promptFile, "utf8").includes("We removed Tests to reduce computational costs.") &&
      !readFileSync(promptFile, "utf8").includes("A Statute's body"),
    "(l) the call's source text is not the Statute's headline alone",
  );
  const f = existsSync(join(dir, "trimmed.yaml")) ? at("trimmed.yaml") : { sources: [] };
  ok(
    isDeepStrictEqual(f.sources, [
      { id: "S1", cite: cite(ST1, "f"), text: "We removed Tests to reduce computational costs." },
    ]),
    `(l) the file's source is not the Statute's headline at its cite: ${JSON.stringify(f.sources)}`,
  );
  const said = join(root, "statute-statement.txt");
  writeFileSync(said, "A slow check is dropped by the team.\n");
  const s = rs(["create", "--statement", said, "--name", "rests", ST1], "stated", dir);
  const fs = s.status === 0 ? at("rests.yaml") : {};
  ok(
    s.status === 0 && isDeepStrictEqual(fs.rests_on, [cite(ST1, "f")]),
    `(l) create --statement beside a Statute does not write rests_on holding its cite: ${s.out}${s.err}`,
  );
  const checked = rs(["check", join(dir, "trimmed.yaml"), join(dir, "rests.yaml")], "single", dir);
  ok(checked.status === 0, `(l) check refuses a file citing a Statute: ${checked.out}`);
  const ruled = { ...f, sources: [{ ...f.sources[0], cite: "coding::rule/cut-tests@" + "f".repeat(64) }] };
  const rulePath = join(root, "rule-cite.yaml");
  writeFileSync(rulePath, stringifyYaml(ruled));
  const refused = rs(["check", rulePath]);
  ok(
    refused.status === 1 && refused.out.includes(rulePath) && refused.out.includes("is not <address>@<hash>"),
    `(l) check passes a source whose cite names a Rule: ${refused.status} ${refused.out}`,
  );
  const other = rs(["create", "coding::rule/a-rule"]);
  ok(
    other.status === 1 &&
      other.calls === 0 &&
      other.out.startsWith("stopped: arguments\n") &&
      other.out.includes("<package>::statute/<local-name>"),
    `(l) an address of a Rule does not stop naming the Statute's form: ${other.status} ${other.out}`,
  );
}

// (m) THE ENGINE IS MISSING (kogaki#1991): `create`, `create --reading` and `check` each stop `engine` with one line
// naming the folder, with no call and nothing written.
{
  const none = join(root, "no-engine");
  const dir = planRs("no-engine");
  for (const [label, args] of [
    ["create", ["create", L1, L2]],
    ["create --reading", ["create", "--reading", "2000-01-01T00-00-00-000Z", "--apex", "1"]],
    ["check", ["check", join(rsDir, "costly.yaml")]],
  ]) {
    const x = rs(args, "two", dir, { SME_HOME: none });
    const lines = x.out.trim().split("\n");
    ok(
      x.status === 1 &&
        lines.length === 2 &&
        lines[0] === "stopped: engine" &&
        lines[1].includes(none) &&
        x.calls === 0 &&
        !existsSync(dir),
      `(m) ${label} with no engine at SME_HOME did not stop engine naming the folder: ${x.status} ${x.calls} ${x.out}`,
    );
  }
}

// (n) THE MODEL CALL (kogaki#1991): a call that dies stops `call` with the engine's line; a model binary that cannot
// run, and the model command run with no binary named, never reach a `claude` on PATH.
{
  const dir = planRs("die");
  const x = rs(["create", L1, L2], "die", dir);
  ok(
    x.status === 1 &&
      x.out.startsWith("stopped: call\n") &&
      x.out.includes("the model command failed") &&
      x.out.includes("the stub died") &&
      x.calls === 1 &&
      !existsSync(dir),
    `(n) a call that dies did not stop call with the engine's line: ${x.status} ${x.calls} ${x.out}${x.err}`,
  );
  const fakeBin = join(root, "fake-bin");
  const ran = join(root, "claude-ran");
  mkdirSync(fakeBin);
  writeFileSync(join(fakeBin, "claude"), `#!/bin/sh\necho ran >> "${ran}"\necho stub 1\n`, { mode: 0o755 });
  const broken = join(root, "broken.sh");
  writeFileSync(broken, "#!/bin/sh\nexit 4\n", { mode: 0o755 });
  const path = `${fakeBin}:${process.env.PATH}`;
  const y = rs(["create", L1, L2], "two", dir, { KOGAKI_JUDGE_CLI: broken, PATH: path });
  ok(
    y.status !== 0 && y.calls === 0 && !existsSync(ran) && !existsSync(dir),
    `(n) a model binary that cannot run fell through to claude on PATH, or wrote a file: ${y.status} ${y.out}${y.err}`,
  );
  const z = spawnSync(process.execPath, ["src/rs/model-call.mjs"], {
    input: "a prompt",
    encoding: "utf8",
    env: { ...process.env, PATH: path, KOGAKI_RS_JUDGE: "", KOGAKI_RS_CALLS: join(root, "calls") },
  });
  ok(
    z.status === 1 && z.stderr.includes("KOGAKI_RS_JUDGE") && !existsSync(ran),
    `(n) the model command with no binary named did not exit 1 before any call: ${z.status} ${z.stderr}`,
  );
}

// (o) THE PLAN (kogaki#2069): `create` given no `--plan` is refused naming the flag, with no call and nothing written;
// `check` naming no file and no plan is refused; a `create` into a plan with no plan file writes the RS file into
// that plan's rs/ and says in its last line that no page is drawn; `check --plan` reads that rs/ alone.
{
  const bare = (args) => {
    writeFileSync(count, "");
    const r = spawnSync(process.execPath, ["src/rs.mjs", ...args], {
      encoding: "utf8",
      timeout: 60000,
      env: env("two", {}),
    });
    return { status: r.status, out: r.stdout, calls: readFileSync(count, "utf8").length };
  };
  const runs = existsSync(join(root, "runs")) ? readdirSync(join(root, "runs")).length : 0;
  const none = bare(["create", L1, L2]);
  ok(
    none.status === 1 &&
      none.out.startsWith("stopped: arguments") &&
      none.out.includes("--plan") &&
      none.calls === 0 &&
      readdirSync(join(root, "runs")).length === runs,
    `(o) create with no --plan was not refused naming the flag with nothing written: ${none.status} ${none.calls} ${none.out}`,
  );
  const noFile = bare(["check"]);
  ok(
    noFile.status === 1 && noFile.out.includes("--plan"),
    `(o) check naming no file and no --plan was not refused: ${noFile.status} ${noFile.out}`,
  );
  const dir = planRs("fresh");
  const made = rs(["create", L1, L2], "two", dir);
  ok(
    made.status === 0 &&
      readdirSync(dir).join() === "costly.yaml" &&
      made.page?.startsWith("page: not drawn") &&
      !existsSync(join(dirname(dir), "dossier.html")),
    `(o) create --plan did not write into the plan's rs/ and say no page is drawn: ${made.status} ${made.out} ${made.page}`,
  );
  const checked = rs(["check"], "two", dir);
  ok(
    checked.status === 0 &&
      checked.out.trim().split("\n").length === 1 &&
      checked.out.startsWith(join(dir, "costly.yaml")) &&
      checked.page?.startsWith("page: not drawn"),
    `(o) check --plan did not read the plan's rs/ alone: ${checked.status} ${checked.out}`,
  );
}

rmSync(root, { recursive: true, force: true });
if (fails.length) {
  for (const f of fails) console.log(`FAIL: ${f}`);
  console.log(`rs: ${fails.length} of ${cases} case(s) failed`);
  process.exit(1);
}
console.log(`rs: ${cases} case(s) pass`);
