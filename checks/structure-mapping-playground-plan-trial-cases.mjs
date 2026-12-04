// The cases of check-structure-mapping-playground-plan-trial.sh (kogaki#2054, kogaki#2056): `plan-trial.mjs run|page` over a copy of
// the tree, a DocumentPlan of three RS files, a Move library of one Move and a stand-in program answering every call.
// No model is called.
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
  chmodSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";

const repo = join(dirname(fileURLToPath(import.meta.url)), "..");
const { stringifyYaml, parseYaml } = await import(pathToFileURL(join(repo, "src/yaml.mjs")).href);

const fails = [];
let cases = 0;
const ok = (cond, msg) => {
  cases += 1;
  if (!cond) fails.push(msg);
};

// ---- the copy of the tree: src/ and prompts/ copied, so a prompt file can be changed in it ----
const root = mkdtempSync(join(tmpdir(), "plan-trial-"));
const tree = join(root, "tree");
mkdirSync(tree);
for (const d of ["src", "prompts"]) cpSync(join(repo, d), join(tree, d), { recursive: true });
for (const d of ["node_modules", "audiences", "schema", "moves", "SME"])
  if (existsSync(join(repo, d))) symlinkSync(join(repo, d), join(tree, d));
cpSync(join(repo, "kogaki.settings.json"), join(tree, "kogaki.settings.json"));
const COMMAND = join(tree, "src", "structure-mapping-playground", "plan-trial.mjs");

// ---- the plan: three RS files, a, b and c, in that order ----
const work = join(root, "work");
const folder = join(work, "plans", "001_p");
for (const d of [join(work, "rs"), folder]) mkdirSync(d, { recursive: true });
const role = (id, name, words) => ({
  id,
  abstraction: { name, context: `A kind of ${name}.` },
  target: [{ text: "S1", words: [words], attributes: [] }],
});
const pair = (id, name, between, holds, words) => ({
  id,
  between,
  abstraction: { name, holds },
  target: [{ text: "S1", words: [words] }],
});
const rs = (statement, [w1, w2, w3, v1, v2]) => ({
  sources: [{ id: "S1", text: statement }],
  roles: [role("r_1", "inspector", w1), role("r_2", "place", w2), role("r_3", "skipped", w3)],
  relations: [
    pair("c_1", "looks", ["r_1", "r_2"], "The {r_1} looks only at a {r_2}.", v1),
    pair("c_2", "misses", ["r_1", "r_3"], "The {r_1} never sees the {r_3}.", v2),
    {
      id: "c_3",
      relates: ["c_1", "c_2"],
      abstraction: { name: "so", holds: "The {c_1} is why the {c_2}." },
      target: [{ text: "S1", words: ["so"] }],
    },
  ],
  considered: [{ relations: ["c_1", "c_2"], verdict: "connected", why: "The statement joins the two by so." }],
  rests_on: [`coding::lesson/scope_lesson@${"b".repeat(64)}`],
});
const rsFile = (n) => join(work, "rs", `${n}.yaml`);
writeFileSync(
  rsFile("a"),
  stringifyYaml(
    rs("A check looks only where told, so a skipped file stays green.", [
      "A check",
      "where told",
      "a skipped file",
      "looks",
      "stays green",
    ]),
  ),
);
writeFileSync(
  rsFile("b"),
  stringifyYaml(
    rs("A linter reads one folder, so another folder goes unread.", [
      "A linter",
      "one folder",
      "another folder",
      "reads",
      "goes unread",
    ]),
  ),
);
writeFileSync(
  rsFile("c"),
  stringifyYaml(
    rs("A guard watches the door, so the window stays open.", [
      "A guard",
      "the door",
      "the window",
      "watches",
      "stays open",
    ]),
  ),
);
const plan = join(folder, "document-plan.yaml");
writeFileSync(
  plan,
  stringifyYaml({
    order: ["a", "b", "c"],
    connections: [
      { satellite: "a", relation: "background", nucleus: "b" },
      { satellite: "c", relation: "evidence", nucleus: "b" },
    ],
  }),
);

// ---- the Move library: one Move of three Segments, each binding one sentence ----
const moves = join(root, "moves");
mkdirSync(moves);
writeFileSync(join(moves, "ROLES.json"), readFileSync(join(repo, "moves", "ROLES.json")));
writeFileSync(
  join(moves, "three_steps.yaml"),
  stringifyYaml({
    id: "three_steps",
    description: "a fixture Move.",
    takes: [],
    leaves: [],
    breaks: ["breaks if a step is dropped."],
    segments: [
      { bind: 1, domain: "own", edges: [] },
      { bind: 2, domain: "own", edges: [{ sense: "Conjunction", to: [1] }] },
      { bind: 3, domain: "own", edges: [{ sense: "Conjunction", to: [2] }] },
    ],
  }),
);

// ---- the stand-in: every call logged by its kind; readings, Readbacks and Paragraphs answered ----
const stub = join(root, "stand-in.mjs");
const log = join(root, "calls.jsonl");
writeFileSync(
  stub,
  `#!/usr/bin/env node
import { appendFileSync, existsSync, readFileSync } from "node:fs";
if (process.argv.includes("--version")) { console.log("stand-in 1.0"); process.exit(0); }
const c = []; process.stdin.on("data", (d) => c.push(d)); process.stdin.on("end", () => {
  const prompt = Buffer.concat(c).toString("utf8");
  const log = process.env.PT_LOG;
  const n = existsSync(log) ? readFileSync(log, "utf8").split("\\n").filter(Boolean).length + 1 : 1;
  const say = (kind, result) => {
    appendFileSync(log, JSON.stringify({ kind }) + "\\n");
    const fmt = process.argv[process.argv.indexOf("--output-format") + 1];
    process.stdout.write(fmt === "stream-json" ? JSON.stringify({ type: "result", result }) + "\\n" : fmt === "json" ? JSON.stringify({ result }) : result);
    process.exit(0);
  };
  if (prompt.includes("paragraph_plan_name_senses")) {
    const marker = "----- INPUT (JSON) -----";
    const input = JSON.parse(prompt.slice(prompt.lastIndexOf(marker) + marker.length));
    const k = input.sentences.length;
    const pairs = [];
    for (let i = 1; i <= k; i++) for (let j = i + 1; j <= k; j++) pairs.push({ pair: [i, j], senses: [{ sense: "Conjunction", played_by: null }] });
    return say("reading", JSON.stringify({ pairs }));
  }
  const top = (prompt.match(/^\\| \\{c_3\\} \\|.*\\| ([^|]*) \\|$/m) || [])[1] || "";
  if (prompt.startsWith("# Read back the plan of one paragraph")) {
    const parts = prompt.split("\\n").filter((l) => /^\\d+\\. /.test(l)).map((l, i) => ({ part: i + 1, readback: "READBACK-" + (i + 1), sample: "SAMPLE-" + (i + 1) }));
    return say("readback", JSON.stringify({ parts }));
  }
  return say("writer", "\\nPARA" + n + " says that " + top.replace(/\\{[^{}]*\\}/g, " ").replace(/\\s+/g, " ").trim().toLowerCase());
});
`,
);
chmodSync(stub, 0o755);

const callsLogged = () =>
  existsSync(log)
    ? readFileSync(log, "utf8")
        .split("\n")
        .filter(Boolean)
        .map((l) => JSON.parse(l).kind)
    : [];
let seen = 0;
const trialRun = (dir, args = []) => {
  const r = spawnSync(process.execPath, [COMMAND, "run", "--trial", dir, "--moves-dir", moves, ...args], {
    cwd: work,
    encoding: "utf8",
    env: { ...process.env, KOGAKI_JUDGE_CLI: stub, PT_LOG: log, KOGAKI_SETTINGS: join(tree, "kogaki.settings.json") },
    timeout: 120000,
  });
  const all = callsLogged();
  const calls = all.slice(seen);
  seen = all.length;
  const writes = [...r.stdout.matchAll(/^write (\S+): (.*)$/gm)].map((m) => ({ cell: m[1], why: m[2] }));
  return { ...r, calls, writes, out: `${r.stdout}${r.stderr}` };
};
const trialDir = join(work, "runs", "structure-mapping-playground", "t1");
mkdirSync(trialDir, { recursive: true });
const V1 = {
  id: "v1",
  central_claim: { a: "The {r_1} misses the {r_3} it never looks at.", b: "The {c_1} is why the {c_2}." },
};
const setTrial = (dir, t) => writeFileSync(join(dir, "trial.yaml"), stringifyYaml(t));
const base = { document_plan: plan, legs: ["a", "b"], claims_block: false, runs: 1, variants: [V1] };
let trial = structuredClone(base);
setTrial(trialDir, trial);
const cell = (v, run, leg, f) => join(trialDir, "cells", v, `run-${run}`, leg, f);
const read = (p) => (existsSync(p) ? readFileSync(p, "utf8") : "");
const page = () => read(join(trialDir, "page.html"));
const pageOf = (v, run) => read(join(trialDir, "pages", `${v}-run-${run}.html`));
// One part of a Leg on a page: from its card to the card's end.
const partOf = (html, leg, id) => {
  const at = html.indexOf(`<section class="card" id="${leg}-${id}">`);
  return at < 0 ? "" : html.slice(at, html.indexOf("</section>", at));
};
const escHtml = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const PARTS = [
  "Move structure",
  "Segments",
  "The Leg's Senses",
  "Readback and Sample",
  "Packet",
  "Proposition and Paragraph",
  "Bindings",
  "Mapping",
  "Analogy Mapping",
  "Structure",
  "Call Records",
  "Model calls",
];
const kinds = (calls) => ({
  reading: calls.filter((k) => k === "reading").length,
  cell: calls.filter((k) => k !== "reading").length,
});

// (1) A first run with one variant: the fitting after ten calls, then two cells after four more.
const first = trialRun(trialDir);
const fit = existsSync(join(trialDir, "fit.yaml")) ? parseYaml(read(join(trialDir, "fit.yaml"))) : {};
ok(
  first.status === 0 &&
    first.calls.length === 14 &&
    first.calls.slice(0, 10).every((k) => k === "reading") &&
    first.calls.slice(10).every((k) => k !== "reading") &&
    fit.a?.move === "three_steps" &&
    fit.b?.move === "three_steps" &&
    first.writes.length === 2 &&
    /calls: 10 for the fitting, 4 for the cells, 14 in all/.test(first.stdout),
  `(1) a first run did not fit after ten calls and write two cells after four more: ${JSON.stringify(first.calls)} ${first.out}`,
);

// (2) Each Packet's top Relation row holds the variant's sentence, none holds the claims block, b's holds a's Paragraph.
const packetA = read(cell("v1", 1, "a", "packet.md"));
const packetB = read(cell("v1", 1, "b", "packet.md"));
const paraA = read(cell("v1", 1, "a", "paragraph.md"));
ok(
  packetA.includes(`| {c_3} | so | Relation | {c_1}, {c_2} | ${V1.central_claim.a} |`) &&
    packetB.includes(`| {c_3} | so | Relation | {c_1}, {c_2} | ${V1.central_claim.b} |`),
  `(2) a Packet's top Relation row does not hold the variant's sentence:\n${packetA}`,
);
ok(
  packetA !== "" && ![packetA, packetB].some((p) => p.includes("The claims this Leg asserts")),
  "(2) a Packet holds the claims block under claims_block: false",
);
ok(
  paraA !== "" && packetB.includes(paraA.trim()),
  "(2) the second Leg's Packet does not hold the first Leg's Paragraph",
);

// (3) The variant's page is the Playground's page once for each Leg, in the plan's order.
{
  const p = pageOf("v1", 1);
  const headings = [...p.matchAll(/<h2[^>]*>([^<]*)<\/h2>/g)].map((m) => m[1]);
  ok(
    JSON.stringify(headings) === JSON.stringify(["Leg a", ...PARTS, "Leg b", ...PARTS]),
    `(3) the page does not hold the twelve parts for a then b: ${JSON.stringify(headings)}`,
  );
  const segments = partOf(p, "a", "segments");
  ok(
    ["#", "Bind target", "given", "domain", "points to", "Sense", "Hypophora"].every((h) =>
      segments.includes(`<th>${h}</th>`),
    ) &&
      segments.includes("a fixture Move.") &&
      segments.includes("The Move was chosen from the reading of the Leg's Senses") &&
      segments.includes("CentralClaim c_3: The inspector misses the skipped it never looks at."),
    `(3) the Segments part does not hold the seven columns, the Move's description, how it was taken and the variant's sentence:\n${segments}`,
  );
  const readback = partOf(p, "a", "readback");
  ok(
    readback.includes("<th>Sample</th>") && readback.includes("SAMPLE-1") && !readback.includes("<details"),
    `(3) the Readback and Sample table is in a fold or holds no Sample:\n${readback}`,
  );
  const lines = packetA.trim().split("\n");
  const packetPart = partOf(p, "a", "packet");
  ok(
    packetPart.includes(escHtml(lines[0])) && packetPart.includes(escHtml(lines[lines.length - 1])),
    "(3) the Packet part does not hold the Packet's first and last lines",
  );
  const prop = partOf(p, "a", "proposition-paragraph");
  ok(
    prop.includes("A check looks only where told, so a skipped file stays green.") &&
      prop.includes(escHtml(paraA.trim().split(" ")[0])) &&
      /longest run of words shared with a sentence of the table: [1-9]\d*/.test(prop) &&
      / <mark>[a-z][^<]*[a-z]<\/mark>[ .]/.test(prop),
    `(3) Proposition and Paragraph does not hold the RS's text, the Paragraph and the count with its words marked:\n${prop}`,
  );
  ok(
    partOf(p, "a", "mapping").includes("a skipped file"),
    "(3) Mapping does not hold the words the RS file has for a Role",
  );
  const calls = partOf(p, "a", "calls");
  ok(
    calls.includes("paragraph_plan_name_senses") &&
      calls.includes("# Read back the plan of one paragraph") &&
      calls.includes(escHtml(lines[0])) &&
      !calls.includes("The prompt of this call was not kept."),
    "(3) Model calls does not hold a reading's prompt, the Readback's prompt and the Packet as the Writer's prompt",
  );
}

// (4) A second run with nothing changed makes no call.
const second = trialRun(trialDir);
ok(second.status === 0 && second.calls.length === 0, `(4) a second run with nothing changed made calls: ${second.out}`);

// (5) A second variant added: four calls, none for the first variant, no fitting.
trial.variants.push({ id: "v2", central_claim: { a: "The {c_1} and the {c_2} come together." } });
setTrial(trialDir, trial);
const added = trialRun(trialDir);
ok(
  added.status === 0 &&
    kinds(added.calls).reading === 0 &&
    kinds(added.calls).cell === 4 &&
    added.writes.length === 2 &&
    added.writes.every((w) => w.cell.startsWith("v2/")),
  `(5) a second variant did not write its two cells alone in four calls: ${added.out}`,
);
{
  const index = page();
  const [one, two] = [pageOf("v1", 1), pageOf("v2", 1)];
  ok(
    index.includes('<a href="pages/v1-run-1.html">variant v1, run 1</a>') &&
      index.includes('<a href="pages/v2-run-1.html">variant v2, run 1</a>'),
    `(5) page.html does not link both pages, naming each variant and its run:\n${index}`,
  );
  ok(
    one !== "" && two !== "" && !one.includes("v2") && !two.includes("v1"),
    "(5) a variant's page holds the other variant's id",
  );
  ok(
    [index, one, two].every((h) => !/<h\d[^>]*>(The fitting|Run 1)<\/h\d>/.test(h)),
    "(5) a page holds the heading The fitting or Run 1",
  );
}

// (6) The sentence of the second Leg changed in one variant: two calls, and the page shows the former Paragraph.
const formerB = read(cell("v2", 1, "b", "paragraph.md")).trim();
trial.variants[1].central_claim.b = "Finished prose, written with no symbol at all.";
setTrial(trialDir, trial);
const secondLeg = trialRun(trialDir);
ok(
  secondLeg.status === 0 &&
    secondLeg.calls.length === 2 &&
    secondLeg.writes.length === 1 &&
    secondLeg.writes[0].cell === "v2/run-1/b" &&
    secondLeg.writes[0].why === "the trial file",
  `(6) a changed sentence of the second Leg did not write that cell alone in two calls: ${secondLeg.out}`,
);
ok(
  formerB !== "" &&
    partOf(pageOf("v2", 1), "b", "proposition-paragraph").includes(
      `<details class="part"><summary>the Paragraph before the last run</summary><div class="prose">${escHtml(formerB)}</div></details>`,
    ),
  "(6) the Leg's page does not show the former Paragraph of the cell written again in a fold",
);

// (7) The sentence of the first Leg changed in one variant: four calls, all in that variant.
trial.variants[1].central_claim.a = "The {r_2} hides the {r_3}.";
setTrial(trialDir, trial);
const firstLeg = trialRun(trialDir);
ok(
  firstLeg.status === 0 &&
    firstLeg.calls.length === 4 &&
    firstLeg.writes.map((w) => `${w.cell} ${w.why}`).join() ===
      "v2/run-1/a the trial file,v2/run-1/b an earlier Paragraph",
  `(7) a changed sentence of the first Leg did not write that variant's two cells in four calls: ${firstLeg.out}`,
);

// (8) claims_block: true: every cell is written again and every Packet holds the heading.
trial.claims_block = true;
setTrial(trialDir, trial);
const claims = trialRun(trialDir);
const packets = () => ["v1", "v2"].flatMap((v) => ["a", "b"].map((l) => read(cell(v, 1, l, "packet.md"))));
ok(
  claims.status === 0 && claims.writes.length === 4 && claims.calls.length === 8,
  `(8) claims_block: true did not write every cell again: ${claims.out}`,
);
ok(
  packets().every((p) => p.includes("The claims this Leg asserts")),
  "(8) a Packet does not hold the claims heading",
);
trial.claims_block = false;
setTrial(trialDir, trial);
trialRun(trialDir);

// (9) A line every Packet renders changed in the copy of the tree: every cell; a line of a block none renders: no call.
const passage = join(tree, "prompts", "draft", "_packet.prompt");
const original = read(passage);
writeFileSync(
  passage,
  original.replace(
    "A symbol in braces stands for the row that carries it.",
    "A symbol in braces names the row that carries it.",
  ),
);
const rendered = trialRun(trialDir);
ok(
  rendered.status === 0 && rendered.writes.length === 4 && rendered.writes.some((w) => w.why === "a prompt file"),
  `(9) a changed line every Packet renders did not write every cell again: ${rendered.out}`,
);
writeFileSync(
  passage,
  read(passage).replace(
    "The situation is this: {{plan.base.description}}",
    "The situation reads: {{plan.base.description}}",
  ),
);
const unrendered = trialRun(trialDir);
ok(
  unrendered.status === 0 && unrendered.calls.length === 0,
  `(9) a changed line no Packet renders made calls: ${unrendered.out}`,
);

// (10) runs: 2: the cells of run 1 are kept and those of run 2 written.
trial.runs = 2;
setTrial(trialDir, trial);
const runs = trialRun(trialDir);
ok(
  runs.status === 0 &&
    runs.writes.length === 4 &&
    runs.writes.every((w) => w.cell.includes("/run-2/")) &&
    runs.calls.length === 8,
  `(10) runs: 2 did not write run 2 alone: ${runs.out}`,
);

// (11) An RS file changed after the fitting: no fitting call, the page names the Leg; run --fit makes ten calls.
writeFileSync(rsFile("a"), read(rsFile("a")).replace("A kind of place.", "A kind of spot."));
const changedRs = trialRun(trialDir);
ok(
  changedRs.status === 0 &&
    kinds(changedRs.calls).reading === 0 &&
    pageOf("v1", 1).includes("The RS file of a has changed since its Move was chosen."),
  `(11) a changed RS file was fitted again, or the page does not name the Leg: ${changedRs.out}`,
);
const refit = trialRun(trialDir, ["--fit"]);
ok(
  refit.status === 0 &&
    kinds(refit.calls).reading === 10 &&
    refit.writes.length === 8 &&
    refit.writes.every((w) => ["the fitting", "an earlier Paragraph"].includes(w.why)),
  `(11) run --fit did not make ten reading calls: ${refit.out}`,
);

// (12) run --dry over a changed trial file lists the cells and the number of calls and makes none.
trial.variants[0].central_claim.b = "The {c_2} follows from the {c_1}.";
setTrial(trialDir, trial);
const dry = trialRun(trialDir, ["--dry"]);
ok(
  dry.status === 0 &&
    dry.calls.length === 0 &&
    dry.writes.length === 2 &&
    /calls: 0 for the fitting, 4 for the cells, 4 in all/.test(dry.stdout),
  `(12) run --dry did not list the cells and the calls, or made a call: ${dry.out}`,
);

// (13) Refused with exit 1 and no call.
const refusals = [
  ["Legs not one after another", { legs: ["a", "c"] }, "do not stand one after another"],
  ["an RS the plan does not hold", { legs: ["a", "z"] }, "the plan holds no RS"],
  ["a brace naming no row", { variants: [{ id: "v1", central_claim: { a: "The {r_9} looks." } }] }, "names no row"],
  ["a variant id written twice", { variants: [V1, V1] }, "written twice"],
  ["claims_block neither true nor false", { claims_block: "yes" }, "neither true nor false"],
];
for (const [what, change, says] of refusals) {
  const dir = join(work, "runs", "structure-mapping-playground", `refused-${cases}`);
  mkdirSync(dir, { recursive: true });
  setTrial(dir, { ...base, ...change });
  const r = trialRun(dir);
  ok(
    r.status === 1 && r.calls.length === 0 && r.stderr.includes(says),
    `(13) ${what} was not refused with exit 1 and no call: ${r.out}`,
  );
}

// (14) page --trial writes the pages with no call and changes no file but the pages.
const filesOf = (dir, rel = "") =>
  readdirSync(join(dir, rel), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? filesOf(dir, join(rel, e.name)) : [[join(rel, e.name), read(join(dir, rel, e.name))]],
  );
const notPages = () =>
  JSON.stringify(filesOf(trialDir).filter(([f]) => f !== "page.html" && !f.startsWith(`pages${sep}`)));
const pageCommand = () =>
  spawnSync(process.execPath, [COMMAND, "page", "--trial", trialDir], {
    cwd: work,
    encoding: "utf8",
    env: { ...process.env, KOGAKI_JUDGE_CLI: stub, PT_LOG: log, KOGAKI_SETTINGS: join(tree, "kogaki.settings.json") },
  });
rmSync(join(trialDir, "page.html"), { force: true });
rmSync(join(trialDir, "pages"), { recursive: true, force: true });
const before = notPages();
const pageOnly = pageCommand();
ok(
  pageOnly.status === 0 &&
    callsLogged().length === seen &&
    page().includes("pages/v2-run-2.html") &&
    pageOf("v2", 2).includes("<h2>Model calls</h2>") &&
    notPages() === before,
  `(14) page did not write the pages with no call, or changed another file: ${pageOnly.stdout}${pageOnly.stderr}`,
);

// (15) A trial folder written before the Readback's call was kept: page draws it, and Model calls says so.
for (const [f] of filesOf(trialDir).filter(([f]) => /readback-(prompt|answer)\.md$/.test(f))) rmSync(join(trialDir, f));
const old = pageCommand();
const oldCalls = partOf(pageOf("v1", 1), "a", "calls");
ok(
  old.status === 0 && oldCalls.includes("The prompt of this call was not kept.") && oldCalls.includes("SAMPLE-1"),
  `(15) a trial written before the Readback's call was kept was not drawn with the answer and the line: ${old.stderr}`,
);

rmSync(root, { recursive: true, force: true });
if (fails.length) {
  for (const f of fails) console.log(`FAIL: ${f}`);
  console.log(`structure-mapping-playground-plan-trial: ${fails.length} of ${cases} case(s) failed`);
  process.exit(1);
}
console.log(`structure-mapping-playground-plan-trial: ${cases} case(s) pass`);
