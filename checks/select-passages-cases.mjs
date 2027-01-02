// The cases of checks/check-select-passages.sh (kogaki#2140): `node src/document-plan.mjs select-passages` and the
// selection `check` and `write` of src/reader-path.mjs read, over a fixture plan of four written Legs and a fixed one and
// a fixture MoveSource of four Passages, a stand-in program in the model's place. Run from the repository root; no model
// is called.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const fails = [];
let cases = 0;
const ok = (cond, msg) => {
  cases += 1;
  if (!cond) fails.push(msg);
};
const load = (p) => import(pathToFileURL(join(resolve("."), p)).href);
const { parseYaml } = await load("src/yaml.mjs");
const { readReaderPath } = await load("src/reader-path/file.mjs");
const { withPassages } = await load("src/document-plan/passage-lines.mjs");

const base = mkdtempSync(join(tmpdir(), "select-passages-"));
const STANDIN = join(base, "standin.cjs");
// The stand-in keeps each Prompt of a selection, answers it with the text in STANDIN_REPLY, and writes a Leg by its number.
writeFileSync(
  STANDIN,
  `#!/usr/bin/env node
const fs = require("fs");
if (process.argv.includes("--version")) { console.log("stand-in 1"); process.exit(0); }
const p = fs.readFileSync(0, "utf8");
const leg = /Write the part for statement (\\d+)/.exec(p);
fs.appendFileSync(process.env.STANDIN_LOG, (leg ? leg[1] : "select") + "\\n");
if (!leg) fs.writeFileSync(process.env.STANDIN_LOG + ".prompt", p);
if (!leg && process.env.STANDIN_REPLY === "die") { console.error("the stand-in dies"); process.exit(3); }
console.log(JSON.stringify({ result: leg ? "Prose " + leg[1] : process.env.STANDIN_REPLY }));
`,
);
chmodSync(STANDIN, 0o755);

const TEXTS = {
  state_a_claim: "Mountains decide more than kings do.\n\n## A heading of the book\n\nA river is a border.",
  give_a_case: "Two oceans keep a country safe.",
  turn_to_the_reader: "You have seen the map, and you have seen what it leaves out.",
  draw_the_end: "So the road follows the river.",
};
const SLUGS = Object.keys(TEXTS);
const STATEMENTS = {
  alpha: "A walker skips a file a team owns.",
  bravo: "A check looks only where it is told.",
  charlie: "A suite has a budget a walker set.",
  delta: "A reader keeps a note a writer left.",
};
const IDS = Object.keys(STATEMENTS);
// The plan as a person writes it: comments, a Passage in the middle of a Leg, an id that is not first, and a Statement
// holding lines that read like a Leg's own.
const PLAN = `# A plan written by hand.
move_source: fixture_source   # the book
stretches:
  - id: first
    title: First things
    holds:
      - id: alpha
        passage: give_a_case  # a first guess
        statement: "${STATEMENTS.alpha}"

      - id: opening
        fixed: true
        statement: |
          A fixed text.
          - id: bravo
            passage: none
      # the Leg on checks
      - statement: ${STATEMENTS.bravo}
        id: bravo
  - id: second
    holds:
      - id: nested
        holds:
          - id: charlie
            statement: >-
              A suite has a budget
              a walker set.

      - id: delta
        statement: ${STATEMENTS.delta}
closing_note: "A note."
`;
const CHOICE = {
  alpha: "state_a_claim",
  bravo: "give_a_case",
  charlie: "turn_to_the_reader",
  delta: "draw_the_end",
};
const SELECTED = PLAN.replace("passage: give_a_case  # a", "passage: state_a_claim  # a")
  .replace("        id: bravo\n", "        id: bravo\n        passage: give_a_case\n")
  .replace("              a walker set.\n", "              a walker set.\n            passage: turn_to_the_reader\n")
  .replace(`${STATEMENTS.delta}\n`, `${STATEMENTS.delta}\n        passage: draw_the_end\n`);

const rowsOf = (choice) =>
  Object.entries(choice).map(([leg, passage]) => ({ leg, passage, does: `what ${leg} does`, why: `why ${leg}` }));
const replyOf = (choice) => JSON.stringify({ passages: rowsOf(choice) });
const sha = (text) => createHash("sha256").update(text).digest("hex");

// A FIXTURE ROOT of its own for each group of cases, so the groups run at the same time.
function root(name, text = PLAN) {
  const r = join(base, name);
  const folder = join(r, "plans", "001_fixture");
  const source = join(r, "move-sources", "fixture_source");
  mkdirSync(folder, { recursive: true });
  mkdirSync(source, { recursive: true });
  for (const [slug, passage] of Object.entries({ ...TEXTS, not_listed: "A text INDEX.md leaves out." }))
    writeFileSync(join(source, `${slug}.md`), `slug: ${slug}\nsection: a header\n\n${passage}\n`);
  const rows = SLUGS.map((s, i) => `| ${i + 1} | ${s} | 1 | 1 |`);
  writeFileSync(
    join(source, "INDEX.md"),
    `# Passages\n\n| # | slug | p | s |\n|---|---|---|---|\n${rows.join("\n")}\n`,
  );
  const plan = join(folder, "document-plan.yaml");
  const record = join(folder, "passage-selection.yaml");
  const log = join(r, "calls.log");
  writeFileSync(plan, text);
  const read = (p) => (existsSync(p) ? readFileSync(p, "utf8") : null);
  // One run of a command: `{ status, stdout, stderr, calls, prompt }`, the calls and the Prompt being this run's own.
  const run = (program, args, reply = "", named = ["--plan", "1"]) =>
    new Promise((done) => {
      rmSync(log, { force: true });
      rmSync(`${log}.prompt`, { force: true });
      const child = spawn(process.execPath, [`src/${program}.mjs`, ...args, ...named], {
        env: {
          ...process.env,
          KOGAKI_PLANS_DIR: join(r, "plans"),
          KOGAKI_JUDGE_CLI: STANDIN,
          KOGAKI_RS_UNITS: join(base, "no-units.json"),
          STANDIN_LOG: log,
          STANDIN_REPLY: reply,
        },
      });
      let [stdout, stderr] = ["", ""];
      child.stdout.on("data", (d) => (stdout += d));
      child.stderr.on("data", (d) => (stderr += d));
      child.on("close", (status) =>
        done({
          status,
          stdout,
          stderr,
          said: `${stdout}${stderr}`,
          calls: (read(log) ?? "").split("\n").filter(Boolean),
          prompt: read(`${log}.prompt`) ?? "",
        }),
      );
    });
  return {
    folder,
    plan,
    source,
    select: (args = [], reply = replyOf(CHOICE)) => run("document-plan", ["select-passages", ...args], reply),
    planCheck: () => run("document-plan", ["check", plan], "", []),
    path: (args, reply = replyOf(CHOICE)) => run("reader-path", args, reply),
    text: () => read(plan),
    recordText: () => read(record),
    legs: () => parseYaml(read(record) ?? "legs: []", record).legs,
    put: (t) => writeFileSync(plan, t),
  };
}
const faultsIn = (out) => out.stdout.split("\n").filter((l) => l.startsWith("selection: "));
const oneRefusal = (out) => {
  const said = out.said.trim().split("\n");
  return out.status === 1 && said.length === 1 && said[0].startsWith("refused: ") ? said[0] : null;
};

// ---- the step over the whole plan: its Prompt, the plan's lines and the record ----
async function theStep() {
  const f = root("step");
  const out = await f.select();
  const legs = IDS.map((id) => `- ${id}: ${STATEMENTS[id]}`).join("\n");
  ok(
    out.status === 0 && out.calls.join() === "select" && out.prompt.includes(`\n${legs}\n`),
    `the Prompt does not hold each written Leg's id and Statement in the article's order: ${out.said}${out.prompt.slice(0, 600)}`,
  );
  ok(
    !out.prompt.includes("opening") && !out.prompt.includes("A fixed text."),
    "the Prompt of the selection holds the fixed Leg",
  );
  ok(
    out.prompt.includes("No Passage is chosen for more than 1 of the Legs.\n") && !out.prompt.includes("{{"),
    `the Prompt does not hold the number 1 with no Passage named as used: ${out.prompt.slice(0, 1500)}`,
  );
  ok(
    out.prompt.endsWith(SLUGS.map((s) => `## ${s}\n\n${TEXTS[s]}`).join("\n\n")) && !out.prompt.includes("not_listed"),
    "the Prompt does not end with every listed Passage's slug and whole text, or holds one INDEX.md does not list",
  );
  ok(f.text() === SELECTED, `the plan's file does not differ in its \`passage:\` lines alone: ${f.text()}`);
  ok(
    out.stdout.startsWith(IDS.map((id) => `${id}: ${CHOICE[id]}\n`).join("")),
    `the command does not print one line for each Leg: ${out.stdout}`,
  );
  const record = parseYaml(f.recordText(), "record");
  ok(
    record.model === "claude-opus-5-6" && record.prompt === sha(out.prompt),
    `the record does not hold the model and the hash of the Prompt: ${record.model} ${record.prompt}`,
  );
  const meant = IDS.map((id) => ({
    id,
    statement: sha(STATEMENTS[id]),
    passage: CHOICE[id],
    chosen_by: "selector",
    does: `what ${id} does`,
    why: `why ${id}`,
  }));
  ok(
    JSON.stringify(record.legs) === JSON.stringify(meant),
    `the record does not hold one entry for each Leg, chosen by the selector: ${f.recordText()}`,
  );
  const checked = await f.path(["check"]);
  ok(
    checked.status === 0 && faultsIn(checked).length === 0,
    `check names a Leg of a plan just selected: ${checked.said}`,
  );
}

// ---- the number of uses: in the Prompt, in the reader, and in `check` ----
async function theUses() {
  const f = root("uses", `passage_uses: 2\n${PLAN}`);
  const twice = { ...CHOICE, delta: CHOICE.alpha };
  const out = await f.select([], replyOf(twice));
  ok(
    out.status === 0 && out.prompt.includes("No Passage is chosen for more than 2 of the Legs."),
    `with passage_uses 2 the Prompt does not hold the number 2, or a Passage used twice is refused: ${out.said}`,
  );
  const allowed = await f.path(["check"]);
  ok(allowed.status === 0, `check names a Passage two Legs use where passage_uses is 2: ${allowed.said}`);
  const whole = await f.planCheck();
  ok(whole.status === 0, `the schema of a plan's file does not take passage_uses: ${whole.said}`);
  f.put(f.text().replace("passage_uses: 2\n", ""));
  const beyond = await f.path(["check"]);
  ok(
    beyond.status === 1 &&
      faultsIn(beyond).join() === "selection: the Passage state_a_claim is used by 2 Legs, and `passage_uses` is 1",
    `check does not name the Passage two Legs use where passage_uses is left out: ${beyond.said}`,
  );
  const wrote = await f.path(["write"]);
  ok(
    oneRefusal(wrote)?.includes("the Passage state_a_claim is used by 2 Legs") &&
      wrote.calls.length === 0 &&
      !existsSync(join(f.folder, "draft")),
    `write does not refuse a recorded selection that uses a Passage too often: ${wrote.said}`,
  );
  for (const value of ["3", "many", "0", '"1"', ""]) {
    f.put(`passage_uses: ${value}\n${PLAN}`);
    const said = readReaderPath(f.folder).refusals ?? [];
    ok(said.join() === "its `passage_uses` is not 1 or 2", `the reader takes passage_uses ${value}: ${said}`);
  }
}

// ---- each refusal: one line, exit 1, both files as they were ----
async function refusals(name, rows) {
  const f = root(name);
  await f.select();
  const held = f.recordText();
  for (const [what, { plan = SELECTED, args = [], reply, says, calls = 1 }] of Object.entries(rows)) {
    f.put(plan);
    const out = await f.select(args, reply);
    ok(
      oneRefusal(out)?.includes(says) && out.calls.length === calls,
      `${what} is not refused in one line saying "${says}" after ${calls} call(s): ${out.status} ${out.calls} ${out.said}`,
    );
    ok(f.text() === plan && f.recordText() === held, `${what}: the plan's file or the record is changed`);
  }
}
const withoutLeg = (id) => replyOf(Object.fromEntries(Object.entries(CHOICE).filter(([k]) => k !== id)));
const OF_THE_PLAN = {
  "a plan with no move_source": {
    plan: SELECTED.replace("fixture_source", ""),
    says: "names no MoveSource",
    calls: 0,
  },
  "a plan whose every Leg is fixed": {
    plan: "move_source: fixture_source\nstretches:\n  - id: first\n    holds:\n      - id: alpha\n        fixed: true\n",
    says: "no Leg of the plan takes a Passage",
    calls: 0,
  },
  "a Leg with no Statement": {
    plan: SELECTED.replace(STATEMENTS.delta, ""),
    says: "Leg 5 delta: no Statement is written",
    calls: 0,
  },
  "a Leg the plan does not hold": {
    args: ["--leg", "nobody", "--passage", "give_a_case"],
    says: "the plan holds no Leg nobody",
    calls: 0,
  },
  "a fixed Leg": { args: ["--leg", "opening", "--passage", "give_a_case"], says: "Leg 2 opening is fixed", calls: 0 },
  "a slug INDEX.md does not list, set by name": {
    args: ["--leg", "alpha", "--passage", "not_listed"],
    says: "INDEX.md lists no Passage not_listed",
    calls: 0,
  },
  "a use beyond passage_uses, set by name": {
    args: ["--leg", "alpha", "--passage", "give_a_case"],
    says: "the Passage give_a_case is used by 2 Legs",
    calls: 0,
  },
  "--leg with no --passage": { args: ["--leg", "alpha"], says: "given together", calls: 0 },
};
const OF_THE_REPLY = {
  "a reply that is no JSON": { reply: "alpha: state_a_claim", says: "not one JSON object" },
  "a reply with words before the object": { reply: `Here it is: ${replyOf(CHOICE)}`, says: "not one JSON object" },
  "a reply with no list": { reply: "{}", says: "holds no list `passages`" },
  "a row with no reason": {
    reply: JSON.stringify({ passages: rowsOf(CHOICE).map((r) => ({ ...r, why: " " })) }),
    says: "row 1 of the reply has no text under `why`",
  },
  "a Leg left out": { reply: withoutLeg("charlie"), says: "leaves out the Leg charlie" },
  "a Leg not asked for": { reply: replyOf({ ...CHOICE, opening: "draw_the_end" }), says: "names the Leg opening" },
  "a Leg named twice": {
    reply: JSON.stringify({ passages: [...rowsOf(CHOICE), ...rowsOf({ alpha: "state_a_claim" })] }),
    says: "names the Leg alpha twice",
  },
  "a slug INDEX.md does not list": {
    reply: replyOf({ ...CHOICE, alpha: "not_listed" }),
    says: "the Passage not_listed, which INDEX.md does not list",
  },
  "a Passage named for two Legs": {
    reply: replyOf({ ...CHOICE, alpha: "draw_the_end" }),
    says: "the Passage draw_the_end is used by 2 Legs",
  },
  "a call that dies": { reply: "die", says: "the stand-in dies" },
};

// ---- the maintainer's own choice, kept by the step ----
async function theMaintainer() {
  const f = root("maintainer");
  await f.select();
  await f.select([], replyOf({ ...CHOICE, alpha: "draw_the_end", delta: "state_a_claim" }));
  const set = await f.select(["--leg", "delta", "--passage", "state_a_claim"]);
  const row = f.legs().find((l) => l.id === "delta");
  ok(
    set.status === 0 && set.calls.length === 0 && set.stdout.startsWith("delta: state_a_claim\n"),
    `a Passage set by name makes a call or does not print its line: ${set.calls} ${set.said}`,
  );
  ok(
    row.chosen_by === "maintainer" && row.passage === "state_a_claim" && !("why" in row) && f.legs().length === 4,
    `the record does not name the Leg as chosen by the maintainer beside the other three: ${f.recordText()}`,
  );
  const three = { alpha: "draw_the_end", bravo: "give_a_case", charlie: "turn_to_the_reader" };
  const out = await f.select([], replyOf(three));
  ok(
    out.status === 0 &&
      !out.prompt.includes(STATEMENTS.delta) &&
      out.prompt.includes(" These Passages are already used once by other Legs: state_a_claim.\n"),
    `a later run does not leave the maintainer's Leg out and name its Passage as used: ${out.said}${out.prompt.slice(0, 1400)}`,
  );
  ok(
    f.legs().at(-1).chosen_by === "maintainer" &&
      f.text().includes(`${STATEMENTS.delta}\n        passage: state_a_claim\n`) &&
      out.stdout.includes("\ndelta: state_a_claim\n"),
    `a later run does not keep the maintainer's choice: ${f.recordText()}`,
  );
  const before = [f.text(), f.recordText()].join();
  const clash = await f.select([], replyOf({ ...three, alpha: "state_a_claim" }));
  ok(
    oneRefusal(clash)?.includes("the Passage state_a_claim is used by 2 Legs") &&
      [f.text(), f.recordText()].join() === before,
    `a reply that names the maintainer's Passage again is not refused with both files as they were: ${clash.said}`,
  );
  // THE MAINTAINER'S LEG CHANGED BY HAND: the recorded choice is put back.
  f.put(f.text().replace(/(left\.\n +passage: )state_a_claim/, "$1turn_to_the_reader"));
  const again = await f.select([], replyOf(three));
  ok(
    again.status === 0 && f.text().includes(`${STATEMENTS.delta}\n        passage: state_a_claim\n`),
    `the maintainer's recorded Passage is not put back after a change by hand: ${again.said}`,
  );
  for (const [id, slug] of Object.entries(three)) await f.select(["--leg", id, "--passage", slug]);
  const all = await f.select([], "die");
  ok(
    all.status === 0 && all.calls.length === 0 && f.legs().every((l) => l.chosen_by === "maintainer"),
    `where the maintainer set every Leg the step still makes a call: ${all.calls} ${all.said}`,
  );
}

// ---- `check` and `write` over the selection ----
async function theWriting() {
  const f = root("writing");
  const packet = (id, k) => readFileSync(join(f.folder, "draft", "legs", id, String(k), "packet.md"), "utf8");
  const absent = await f.path(["check"]);
  ok(
    absent.status === 1 &&
      faultsIn(absent).length === 1 &&
      faultsIn(absent)[0].includes("passage-selection.yaml does not stand in the plan's folder"),
    `check does not say that no selection is recorded: ${absent.said}`,
  );
  const refused = await f.path(["write"], "no JSON");
  ok(
    oneRefusal(refused)?.includes("not one JSON object") &&
      refused.calls.join() === "select" &&
      !existsSync(join(f.folder, "draft")) &&
      f.text() === PLAN,
    `write does not stop at a refused selection with no Leg written: ${refused.calls} ${refused.said}`,
  );
  const first = await f.path(["write"]);
  ok(
    first.status === 0 && first.calls[0] === "select" && first.calls.slice(1).sort().join() === "1,3,4,5",
    `write with no recorded selection does not select once before it writes the Legs: ${first.calls} ${first.said}`,
  );
  ok(
    first.stdout.startsWith("alpha: state_a_claim\nbravo: give_a_case\n") &&
      IDS.every((id) => packet(id, 1).includes(TEXTS[CHOICE[id]])),
    `write does not print the step's lines and write each Leg from its selected Passage: ${first.stdout}`,
  );
  const second = await f.path(["write"]);
  ok(
    second.status === 0 && second.calls.length === 0,
    `write over an unchanged selection makes a call: ${second.calls}`,
  );
  const one = await f.path(["write", "--leg", "delta"]);
  ok(one.status === 0 && one.calls.join() === "5", `write --leg over an unchanged selection: ${one.calls} ${one.said}`);

  // A PASSAGE CHANGED BY HAND AND A STATEMENT CHANGED: each is named, and `write` has the selection made again.
  const swapped = { ...CHOICE, alpha: "draw_the_end", delta: "state_a_claim" };
  f.put(
    SELECTED.replace("passage: draw_the_end", "passage: state_a_claim").replace("state_a_claim  #", "draw_the_end  #"),
  );
  const byHand = await f.path(["check"]);
  ok(
    byHand.status === 1 &&
      faultsIn(byHand).join("|") ===
        ["Leg 1 alpha", "Leg 5 delta"]
          .map((l) => `selection: ${l}: its Passage is not the one in passage-selection.yaml`)
          .join("|"),
    `check does not name the two Legs whose Passage was changed by hand: ${byHand.said}`,
  );
  const redone = await f.path(["write"], replyOf(swapped));
  ok(
    redone.status === 0 && redone.calls[0] === "select" && redone.calls.filter((c) => c === "select").length === 1,
    `write does not select again after a Passage is changed by hand: ${redone.calls} ${redone.said}`,
  );
  f.put(f.text().replace(STATEMENTS.bravo, "A check looks where it is told."));
  const reworded = await f.path(["check"]);
  ok(
    faultsIn(reworded).join() === "selection: Leg 3 bravo: its Statement is not the one in passage-selection.yaml",
    `check does not name the Leg whose Statement changed: ${reworded.said}`,
  );
  const anew = await f.path(["write", "--leg", "delta"], replyOf(swapped));
  ok(
    anew.status === 0 && anew.calls.join() === "select,5" && (await f.path(["check"])).status === 0,
    `write --leg does not select for the whole plan before it writes its Leg: ${anew.calls} ${anew.said}`,
  );
  // A RECORD THAT CANNOT BE READ is refused, as the maintainer's choices stand in it.
  const record = join(f.folder, "passage-selection.yaml");
  writeFileSync(record, "legs: none\n");
  const unread = await f.path(["write"]);
  ok(
    oneRefusal(unread)?.includes("passage-selection.yaml holds no list `legs`") && unread.calls.length === 0,
    `write over a record that cannot be read is not refused before any call: ${unread.calls} ${unread.said}`,
  );
}

// ---- the plan's text: a Leg's `passage:` line over forms a person writes ----
function theText() {
  ok(withPassages(SELECTED, Object.entries(CHOICE)) === SELECTED, "setting the Passages a plan names changes its text");
  const dashed = "stretches:\n- holds:\n  - passage: >-\n      give_a_case\n    id: a\n  - id: b\n";
  ok(
    withPassages(dashed, [
      ["a", "x"],
      ["b", "y"],
    ]) === "stretches:\n- holds:\n  - passage: x\n    id: a\n  - id: b\n    passage: y\n",
    "a Passage on a Leg's first line, folded over two, is not replaced by one line",
  );
}

try {
  theText();
  await Promise.all([
    theStep(),
    theUses(),
    refusals("of-the-plan", OF_THE_PLAN),
    refusals("of-the-reply", OF_THE_REPLY),
    theMaintainer(),
    theWriting(),
  ]);
} finally {
  rmSync(base, { recursive: true, force: true });
}
if (fails.length) {
  for (const f of fails) console.log(`FAIL: ${f}`);
  process.exit(1);
}
console.log(`select-passages: ${cases} case(s) pass`);
